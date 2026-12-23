import { randomUUID } from "node:crypto";
import ProviderVerification from "../models/ProviderVerification.js";
import ProviderVerificationDocument from "../models/ProviderVerificationDocument.js";
import {
  createProviderDocumentHeadUrl,
  createProviderDocumentUploadUrl
} from "../config/provider-document-storage.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const MAX_DOCUMENTS = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const safeFilename = (value) => value.normalize("NFKC").replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 160);

const publicDocument = (document) => ({
  id: document._id,
  credentialType: document.credentialType,
  originalFilename: document.originalFilename,
  contentType: document.declaredContentType,
  fileSize: document.fileSize,
  status: document.status,
  scanStatus: document.scanStatus,
  uploadedAt: document.uploadedAt,
  createdAt: document.createdAt
});

export const createProviderDocumentUploadIntent = asyncHandler(async (req, res) => {
  const { credentialType, filename, contentType, fileSize, idempotencyKey } = req.validated.body;
  if (fileSize > MAX_FILE_SIZE) {
    return res.status(413).json({ success: false, message: "Document exceeds the 10 MB limit." });
  }

  const verification = await ProviderVerification.findOne({
    provider: req.user._id,
    status: "pending"
  }).select("_id").lean();
  if (!verification) {
    return res.status(409).json({
      success: false,
      message: "Submit provider verification details before uploading supporting documents."
    });
  }

  let document = await ProviderVerificationDocument.findOne({
    provider: req.user._id,
    idempotencyKey
  }).select("+objectKey");
  if (document) {
    const sameRequest = document.verification.toString() === verification._id.toString()
      && document.credentialType === credentialType
      && document.fileSize === fileSize
      && document.declaredContentType === contentType
      && document.originalFilename === safeFilename(filename);
    if (!sameRequest || document.status !== "initiated" || document.uploadExpiresAt <= new Date()) {
      return res.status(409).json({ success: false, message: "Idempotency key was already used for a different or expired upload." });
    }
  } else {
    const activeCount = await ProviderVerificationDocument.countDocuments({
      verification: verification._id,
      status: { $in: ["initiated", "uploaded_pending_scan"] }
    });
    if (activeCount >= MAX_DOCUMENTS) {
      return res.status(409).json({ success: false, message: "A maximum of five active documents is allowed per verification." });
    }

    const objectKey = `quarantine/provider-verifications/${req.user._id}/${randomUUID()}`;
    document = await ProviderVerificationDocument.create({
      provider: req.user._id,
      verification: verification._id,
      credentialType,
      originalFilename: safeFilename(filename),
      declaredContentType: contentType,
      fileSize,
      objectKey,
      idempotencyKey,
      status: "initiated",
      uploadExpiresAt: new Date(Date.now() + 5 * 60 * 1000)
    });
    await document.populate({ path: "provider", select: "_id" });
    document = await ProviderVerificationDocument.findById(document._id).select("+objectKey");
  }

  const uploadUrl = createProviderDocumentUploadUrl(document.objectKey, document.declaredContentType);
  return res.status(201).json({
    success: true,
    message: "Short-lived private upload authorization created. The document remains quarantined pending malware scanning.",
    data: {
      document: publicDocument(document),
      upload: {
        method: "PUT",
        url: uploadUrl,
        requiredHeaders: { "Content-Type": document.declaredContentType },
        expiresAt: document.uploadExpiresAt
      }
    }
  });
});

export const completeProviderDocumentUpload = asyncHandler(async (req, res) => {
  const document = await ProviderVerificationDocument.findOne({
    _id: req.validated.params.id,
    provider: req.user._id
  }).select("+objectKey");
  if (!document) return res.status(404).json({ success: false, message: "Document not found." });
  if (document.status === "uploaded_pending_scan") {
    return res.status(200).json({
      success: true,
      message: "Document upload was already completed and is awaiting security scanning.",
      data: { document: publicDocument(document) }
    });
  }
  if (document.status !== "initiated" || document.uploadExpiresAt <= new Date()) {
    return res.status(409).json({ success: false, message: "Upload authorization is no longer valid." });
  }

  const headUrl = createProviderDocumentHeadUrl(document.objectKey);
  const storageResponse = await fetch(headUrl, { method: "HEAD", signal: AbortSignal.timeout(10000) });
  if (!storageResponse.ok) {
    return res.status(storageResponse.status === 404 ? 409 : 502).json({
      success: false,
      message: storageResponse.status === 404
        ? "The uploaded object was not found in private storage."
        : "Unable to verify the uploaded object with private storage."
    });
  }

  const actualSize = Number(storageResponse.headers.get("content-length"));
  const actualType = storageResponse.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (actualSize !== document.fileSize || actualSize > MAX_FILE_SIZE || actualType !== document.declaredContentType) {
    document.status = "rejected";
    document.scanStatus = "error";
    await document.save();
    return res.status(422).json({
      success: false,
      message: "Stored object metadata does not match the authorized upload. The document has been rejected."
    });
  }

  document.status = "uploaded_pending_scan";
  document.scanStatus = "pending";
  document.uploadedAt = new Date();
  document.storageEtag = storageResponse.headers.get("etag")?.replaceAll('"', "") || null;
  await document.save();

  return res.status(202).json({
    success: true,
    message: "Upload received. The document is quarantined and cannot be reviewed until malware scanning is implemented and completed.",
    data: { document: publicDocument(document) }
  });
});

export const listMyProviderDocuments = asyncHandler(async (req, res) => {
  const verification = await ProviderVerification.findOne({ provider: req.user._id }).select("_id").lean();
  if (!verification) return res.status(200).json({ success: true, data: { documents: [] } });
  const documents = await ProviderVerificationDocument.find({
    verification: verification._id,
    provider: req.user._id,
    status: { $ne: "deleted" }
  }).sort({ createdAt: -1 }).lean();
  return res.status(200).json({
    success: true,
    data: { documents: documents.map(publicDocument) }
  });
});
