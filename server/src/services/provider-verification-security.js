import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createHash, randomUUID } from "node:crypto";
import net from "node:net";

const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);
let s3Client;

class ProviderDocumentSecurityError extends Error {
  constructor(message, statusCode = 503) {
    super(message);
    this.name = "ProviderDocumentSecurityError";
    this.statusCode = statusCode;
  }
}

const getStorageConfig = () => {
  const { PROVIDER_DOCUMENT_S3_BUCKET, PROVIDER_DOCUMENT_S3_REGION, PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID, PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY } = process.env;
  if (!PROVIDER_DOCUMENT_S3_BUCKET || !PROVIDER_DOCUMENT_S3_REGION || !PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID || !PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY) {
    throw new ProviderDocumentSecurityError("Provider document storage is not configured.");
  }
  return {
    bucket: PROVIDER_DOCUMENT_S3_BUCKET,
    region: PROVIDER_DOCUMENT_S3_REGION,
    endpoint: process.env.PROVIDER_DOCUMENT_S3_ENDPOINT || undefined,
    forcePathStyle: process.env.PROVIDER_DOCUMENT_S3_FORCE_PATH_STYLE === "true",
    accessKeyId: PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID,
    secretAccessKey: PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY
  };
};

const getS3 = (config) => {
  if (!s3Client) {
    s3Client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: config.forcePathStyle,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey }
    });
  }
  return s3Client;
};

const detectDocumentType = (buffer) => {
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  return null;
};

const scanWithClamAv = (buffer) => new Promise((resolve, reject) => {
  const host = process.env.CLAMAV_HOST;
  const port = Number(process.env.CLAMAV_PORT || 3310);
  if (!host) return reject(new ProviderDocumentSecurityError("Malware scanning is unavailable; document uploads are disabled.", 503));
  if (buffer.length > MAX_DOCUMENT_BYTES) return reject(new ProviderDocumentSecurityError("Document exceeds the upload limit.", 413));

  const socket = net.createConnection({ host, port });
  let response = "";
  let settled = false;
  const finish = (error) => {
    if (settled) return;
    settled = true;
    socket.destroy();
    error ? reject(error) : resolve();
  };
  socket.setTimeout(10000, () => finish(new ProviderDocumentSecurityError("Malware scanner timed out; document was not accepted.", 503)));
  socket.on("error", () => finish(new ProviderDocumentSecurityError("Malware scanner is unavailable; document was not accepted.", 503)));
  socket.on("data", (chunk) => {
    response += chunk.toString("utf8");
    if (response.length > 4096) return finish(new ProviderDocumentSecurityError("Invalid malware scanner response.", 503));
    const terminator = response.indexOf("\0");
    if (terminator === -1) return;
    if (terminator !== response.length - 1) return finish(new ProviderDocumentSecurityError("Invalid malware scanner response.", 503));
    const reply = response.slice(0, terminator);
    if (/^stream: .* FOUND$/.test(reply)) return finish(new ProviderDocumentSecurityError("The uploaded document failed malware scanning.", 422));
    if (reply === "stream: OK") return finish();
    return finish(new ProviderDocumentSecurityError("Malware scanning could not verify this document.", 503));
  });
  socket.on("end", () => finish(new ProviderDocumentSecurityError("Malware scanner returned an incomplete response.", 503)));
  socket.on("close", () => finish(new ProviderDocumentSecurityError("Malware scanner closed unexpectedly.", 503)));
  socket.on("connect", () => {
    socket.write(Buffer.from("zINSTREAM\0", "ascii"));
    const chunkSize = 64 * 1024;
    for (let offset = 0; offset < buffer.length; offset += chunkSize) {
      const chunk = buffer.subarray(offset, Math.min(offset + chunkSize, buffer.length));
      const length = Buffer.alloc(4);
      length.writeUInt32BE(chunk.length, 0);
      socket.write(length);
      socket.write(chunk);
    }
    socket.write(Buffer.alloc(4));
  });
});

export const scanAndStoreProviderDocument = async (buffer, { providerId, originalName, declaredMimeType }) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || buffer.length > MAX_DOCUMENT_BYTES) {
    throw new ProviderDocumentSecurityError("Document must be between 8 bytes and 8 MB.", 400);
  }
  const detectedMimeType = detectDocumentType(buffer);
  if (!detectedMimeType || !ALLOWED_TYPES.has(detectedMimeType) || detectedMimeType !== declaredMimeType) {
    throw new ProviderDocumentSecurityError("Document content does not match an allowed PDF, JPEG, or PNG file.", 415);
  }

  await scanWithClamAv(buffer);
  const config = getStorageConfig();
  const storageKey = `provider-verification/${providerId}/${randomUUID()}`;
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  await getS3(config).send(new PutObjectCommand({
    Bucket: config.bucket,
    Key: storageKey,
    Body: buffer,
    ContentLength: buffer.length,
    ContentType: detectedMimeType,
    ServerSideEncryption: "AES256",
    Metadata: { sha256, providerid: String(providerId) }
  }));

  return {
    storageKey,
    originalName: String(originalName || "verification-document").replaceAll("/", "_").replaceAll("\\", "_").replaceAll("\r", "_").replaceAll("\n", "_").replaceAll("\0", "_").slice(0, 180),
    mimeType: detectedMimeType,
    size: buffer.length,
    sha256,
    scanStatus: "clean",
    scannedAt: new Date()
  };
};

export const createProviderDocumentReadUrl = async ({ storageKey }) => {
  const config = getStorageConfig();
  return getSignedUrl(getS3(config), new GetObjectCommand({
    Bucket: config.bucket,
    Key: storageKey,
    ResponseContentDisposition: "inline",
    ResponseCacheControl: "private, no-store"
  }), { expiresIn: 60 });
};

export const deleteProviderDocumentObject = async ({ storageKey }) => {
  const config = getStorageConfig();
  await getS3(config).send(new DeleteObjectCommand({ Bucket: config.bucket, Key: storageKey }));
};

export { ProviderDocumentSecurityError };
