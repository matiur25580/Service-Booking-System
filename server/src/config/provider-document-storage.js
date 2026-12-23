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
  if (!["HEAD", "GET", "DELETE"].includes(method)) throw new Error("Unsupported storage operation.");
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, ""), dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`, url = objectUrlParts(config, objectKey);
  const signedHeaders = contentType ? "content-type;host" : "host";
  const headers = contentType ? `content-type:${contentType}\nhost:${url.host}` : `host:${url.host}`;
  const params = new URLSearchParams({ "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${config.accessKeyId}/${scope}`, "X-Amz-Date": amzDate, "X-Amz-Expires": String(expiresInSeconds), "X-Amz-SignedHeaders": signedHeaders });
  if (config.sessionToken) params.set("X-Amz-Security-Token", config.sessionToken);
  const query = canonicalQuery(params), canonicalRequest = [method, url.pathname, query, headers, signedHeaders, "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonicalRequest)].join("\n");
  url.search = `${query}&X-Amz-Signature=${hmac(signingKey(config.secretAccessKey, dateStamp, config.region), stringToSign, "hex")}`;
  return url.toString();
};
export const createProviderDocumentUploadForm = ({ objectKey, contentType, maxBytes = 10 * 1024 * 1024 }) => {
  const config = requiredConfig(), now = new Date(), amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8), scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const prefix = config.endpoint.pathname.replace(/\/$/, "");
  const action = new URL(config.endpoint.origin); action.pathname = `${prefix}/${encode(config.bucket)}`;
  const credential = `${config.accessKeyId}/${scope}`, expiresAt = new Date(now.getTime() + 5 * 60 * 1000);
  const conditions = [
    { bucket: config.bucket }, ["starts-with", "$key", objectKey.slice(0, objectKey.lastIndexOf("/") + 1)],
    { "Content-Type": contentType }, ["content-length-range", 1, maxBytes],
    { "x-amz-algorithm": "AWS4-HMAC-SHA256" }, { "x-amz-credential": credential }, { "x-amz-date": amzDate }
  ];
  const fields = { key: objectKey, "Content-Type": contentType, "x-amz-algorithm": "AWS4-HMAC-SHA256", "x-amz-credential": credential, "x-amz-date": amzDate };
  if (config.sessionToken) { conditions.push({ "x-amz-security-token": config.sessionToken }); fields["x-amz-security-token"] = config.sessionToken; }
  const policy = Buffer.from(JSON.stringify({ expiration: expiresAt.toISOString(), conditions })).toString("base64");
  fields.policy = policy;
  fields["x-amz-signature"] = hmac(signingKey(config.secretAccessKey, dateStamp, config.region), policy, "hex");
  return { url: action.toString(), fields, expiresAt };
};
export const createProviderDocumentHeadUrl = (key) => createPresignedObjectUrl({ objectKey: key, method: "HEAD", expiresInSeconds: 60 });
