import { randomUUID } from "node:crypto";
import ProviderVerification from "../models/ProviderVerification.js";
import ProviderVerificationDocument from "../models/ProviderVerificationDocument.js";
import { createProviderDocumentHeadUrl, createProviderDocumentUploadForm } from "../config/provider-document-storage.js";
import { asyncHandler } from "../utils/asyncHandler.js";
const MAX_DOCUMENTS = 5, MAX_FILE_SIZE = 10 * 1024 * 1024;
const safeFilename = (value) => value.normalize("NFKC").replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 160);
const publicDocument = (d) => ({ id: d._id, credentialType: d.credentialType, originalFilename: d.originalFilename, contentType: d.declaredContentType, fileSize: d.fileSize, status: d.status, scanStatus: d.scanStatus, uploadedAt: d.uploadedAt, createdAt: d.createdAt });
export const createProviderDocumentUploadIntent = asyncHandler(async (req, res) => {
  const { credentialType, filename, contentType, fileSize, idempotencyKey } = req.validated.body;
  if (fileSize > MAX_FILE_SIZE) return res.status(413).json({ success: false, message: "Document exceeds the 10 MB limit." });
  const verification = await ProviderVerification.findOne({ provider: req.user._id, status: "pending" }).select("_id").lean();
  if (!verification) return res.status(409).json({ success: false, message: "Submit provider verification details before uploading supporting documents." });
  let document = await ProviderVerificationDocument.findOne({ provider: req.user._id, idempotencyKey }).select("+objectKey");
  if (document) {
    const same = document.verification.toString() === verification._id.toString() && document.credentialType === credentialType && document.fileSize === fileSize && document.declaredContentType === contentType && document.originalFilename === safeFilename(filename);
    if (!same || document.status !== "initiated" || document.uploadExpiresAt <= new Date()) return res.status(409).json({ success: false, message: "Idempotency key was already used for a different or expired upload." });
  } else {
    const count = await ProviderVerificationDocument.countDocuments({ verification: verification._id, status: { $in: ["initiated", "uploaded_pending_scan"] } });
    if (count >= MAX_DOCUMENTS) return res.status(409).json({ success: false, message: "A maximum of five active documents is allowed per verification." });
    document = await ProviderVerificationDocument.create({ provider: req.user._id, verification: verification._id, credentialType, originalFilename: safeFilename(filename), declaredContentType: contentType, fileSize, objectKey: `quarantine/provider-verifications/${req.user._id}/${randomUUID()}`, idempotencyKey, status: "initiated", uploadExpiresAt: new Date(Date.now() + 300000) });
    document = await ProviderVerificationDocument.findById(document._id).select("+objectKey");
  }
  const upload = createProviderDocumentUploadForm({ objectKey: document.objectKey, contentType: document.declaredContentType, maxBytes: MAX_FILE_SIZE });
  return res.status(201).json({ success: true, message: "Short-lived upload authorization created. The document remains quarantined pending malware scanning.", data: { document: publicDocument(document), upload: { method: "POST", url: upload.url, fields: upload.fields, expiresAt: upload.expiresAt } } });
});
export const completeProviderDocumentUpload = asyncHandler(async (req, res) => {
  const document = await ProviderVerificationDocument.findOne({ _id: req.validated.params.id, provider: req.user._id }).select("+objectKey");
  if (!document) return res.status(404).json({ success: false, message: "Document not found." });
  if (document.status === "uploaded_pending_scan") return res.status(200).json({ success: true, message: "Upload already completed and awaiting security scanning.", data: { document: publicDocument(document) } });
  if (document.status !== "initiated" || document.uploadExpiresAt <= new Date()) return res.status(409).json({ success: false, message: "Upload authorization is no longer valid." });
  const response = await fetch(createProviderDocumentHeadUrl(document.objectKey), { method: "HEAD", signal: AbortSignal.timeout(10000) });
  if (!response.ok) return res.status(response.status === 404 ? 409 : 502).json({ success: false, message: response.status === 404 ? "Uploaded object was not found in private storage." : "Unable to verify uploaded object with private storage." });
  const size = Number(response.headers.get("content-length")), type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (size !== document.fileSize || size > MAX_FILE_SIZE || type !== document.declaredContentType) {
    document.status = "rejected"; document.scanStatus = "error"; await document.save();
    return res.status(422).json({ success: false, message: "Stored object metadata mismatch. Document rejected." });
  }
  document.status = "uploaded_pending_scan"; document.scanStatus = "pending"; document.uploadedAt = new Date();
  document.storageEtag = response.headers.get("etag")?.replaceAll('"', "") || null; await document.save();
  return res.status(202).json({ success: true, message: "Upload received. It remains quarantined and cannot be reviewed until malware scanning is completed.", data: { document: publicDocument(document) } });
});
export const listMyProviderDocuments = asyncHandler(async (req, res) => {
  const verification = await ProviderVerification.findOne({ provider: req.user._id }).select("_id").lean();
  if (!verification) return res.status(200).json({ success: true, data: { documents: [] } });
  const docs = await ProviderVerificationDocument.find({ verification: verification._id, provider: req.user._id, status: { $ne: "deleted" } }).sort({ createdAt: -1 }).lean();
  return res.status(200).json({ success: true, data: { documents: docs.map(publicDocument) } });
});
