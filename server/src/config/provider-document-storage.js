import { createHash, createHmac } from "node:crypto";
const encode = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const hmac = (key, value, encoding) => createHmac("sha256", key).update(value).digest(encoding);
const requiredConfig = () => {
  const { PROVIDER_DOCUMENT_S3_BUCKET: bucket, PROVIDER_DOCUMENT_S3_REGION: region, PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID: accessKeyId, PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!bucket || !region || !accessKeyId || !secretAccessKey) { const error = new Error("Provider document private storage is not configured."); error.statusCode = 503; throw error; }
  const endpoint = process.env.PROVIDER_DOCUMENT_S3_ENDPOINT || `https://s3.${region}.amazonaws.com`;
  const parsedEndpoint = new URL(endpoint);
  if (parsedEndpoint.protocol !== "https:" && process.env.NODE_ENV === "production") { const error = new Error("Provider document storage endpoint must use HTTPS in production."); error.statusCode = 503; throw error; }
  return { bucket, region, accessKeyId, secretAccessKey, sessionToken: process.env.PROVIDER_DOCUMENT_S3_SESSION_TOKEN, endpoint: parsedEndpoint };
};
const signingKey = (secret, date, region) => hmac(hmac(hmac(hmac(`AWS4${secret}`, date), region), "s3"), "aws4_request");
const canonicalQuery = (params) => [...params.entries()].sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv)).map(([k, v]) => `${encode(k)}=${encode(v)}`).join("&");
const objectUrlParts = (config, objectKey) => {
  const prefix = config.endpoint.pathname.replace(/\/$/, "");
  const path = `${prefix}/${encode(config.bucket)}/${objectKey.split("/").map(encode).join("/")}`;
  const url = new URL(config.endpoint.origin); url.pathname = path; return url;
};
export const createPresignedObjectUrl = ({ objectKey, method, expiresInSeconds, contentType }) => {
  const config = requiredConfig();
  if (!["PUT", "HEAD", "GET", "DELETE"].includes(method)) throw new Error("Unsupported storage operation.");
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8), scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const url = objectUrlParts(config, objectKey), signedHeaders = contentType ? "content-type;host" : "host";
  const headers = contentType ? `content-type:${contentType}\nhost:${url.host}` : `host:${url.host}`;
  const params = new URLSearchParams({ "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${config.accessKeyId}/${scope}`, "X-Amz-Date": amzDate, "X-Amz-Expires": String(expiresInSeconds), "X-Amz-SignedHeaders": signedHeaders });
  if (config.sessionToken) params.set("X-Amz-Security-Token", config.sessionToken);
  const query = canonicalQuery(params), canonicalRequest = [method, url.pathname, query, headers, signedHeaders, "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonicalRequest)].join("\n");
  const signature = hmac(signingKey(config.secretAccessKey, dateStamp, config.region), stringToSign, "hex");
  url.search = `${query}&X-Amz-Signature=${signature}`; return url.toString();
};
export const createProviderDocumentUploadUrl = (key, type) => createPresignedObjectUrl({ objectKey: key, method: "PUT", expiresInSeconds: 300, contentType: type });
export const createProviderDocumentHeadUrl = (key) => createPresignedObjectUrl({ objectKey: key, method: "HEAD", expiresInSeconds: 60 });
