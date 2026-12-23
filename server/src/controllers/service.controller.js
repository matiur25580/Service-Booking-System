import mongoose from "mongoose";
import Category from "../models/Category.js";
import Service from "../models/Service.js";
import AdminAuditLog from "../models/AdminAuditLog.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const servicePopulation = [
  { path: "category", select: "name slug" },
  { path: "provider", select: "name providerVerificationStatus providerVerificationExpiresAt" }
];

const addProviderTrustSignal = (service) => {
  if (service?.provider) {
    service.provider.isVerified = service.provider.providerVerificationStatus === "approved"
      && service.provider.providerVerificationExpiresAt
      && service.provider.providerVerificationExpiresAt > new Date();
  }
  return service;
};

export const listServices = asyncHandler(async (req, res) => {
  const { page, limit, sort, q, category, providerId, currency, minPrice, maxPrice } = req.validated.query;
  const filter = { status: "active" };
  if (category) {
    const categoryRecord = await Category.findOne({ slug: category, isActive: true }).select("_id").lean();
    if (!categoryRecord) {
      return res.status(200).json({ success: true, data: { services: [], pagination: { page, limit, total: 0, totalPages: 0 } } });
    }
    filter.category = categoryRecord._id;
  }
  if (providerId) filter.provider = new mongoose.Types.ObjectId(providerId);
  if (currency) filter.currency = currency;
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.priceAmount = {};
    if (minPrice !== undefined) filter.priceAmount.$gte = minPrice;
    if (maxPrice !== undefined) filter.priceAmount.$lte = maxPrice;
  }
  if (q) filter.$text = { $search: q };
  const sortOptions = sort === "price_asc"
    ? { priceAmount: 1, _id: 1 }
    : sort === "price_desc"
      ? { priceAmount: -1, _id: 1 }
      : q ? { score: { $meta: "textScore" }, createdAt: -1 } : { createdAt: -1 };
  let query = Service.find(filter).populate(servicePopulation).skip((page - 1) * limit).limit(limit).lean();
  if (q) query = query.select({ score: { $meta: "textScore" } });
  const [services, total] = await Promise.all([query.sort(sortOptions), Service.countDocuments(filter)]);
  return res.status(200).json({
    success: true,
    data: { services: services.map(addProviderTrustSignal), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }
  });
});

export const getServiceById = asyncHandler(async (req, res) => {
  const service = await Service.findOne({ _id: req.validated.params.id, status: "active" })
    .populate(servicePopulation).lean();
  if (!service) return res.status(404).json({ success: false, message: "Service not found." });
  return res.status(200).json({ success: true, data: { service: addProviderTrustSignal(service) } });
});

export const listMyServices = asyncHandler(async (req, res) => {
  const services = await Service.find({ provider: req.user._id })
    .populate({ path: "category", select: "name slug" })
    .sort({ updatedAt: -1 }).lean();
  return res.status(200).json({ success: true, data: { services } });
});

export const createService = asyncHandler(async (req, res) => {
  const { categoryId, ...fields } = req.validated.body;
  const category = await Category.findOne({ _id: categoryId, isActive: true }).select("_id");
  if (!category) return res.status(400).json({ success: false, message: "Choose an active service category." });
  const service = await Service.create({ ...fields, category: category._id, provider: req.user._id, status: "pending_review" });
  return res.status(201).json({ success: true, message: "Service submitted for admin review.", data: { service } });
});

export const updateMyService = asyncHandler(async (req, res) => {
  const { categoryId, ...fields } = req.validated.body;
  const service = await Service.findOne({ _id: req.validated.params.id, provider: req.user._id });
  if (!service) return res.status(404).json({ success: false, message: "Service not found." });
  if (service.status === "inactive") return res.status(409).json({ success: false, message: "Inactive services cannot be edited." });
  if (categoryId) {
    const category = await Category.findOne({ _id: categoryId, isActive: true }).select("_id");
    if (!category) return res.status(400).json({ success: false, message: "Choose an active service category." });
    service.category = category._id;
  }
  Object.assign(service, fields);
  service.status = "pending_review";
  service.rejectionReason = null;
  await service.save();
  return res.status(200).json({ success: true, message: "Service updated and submitted for admin review.", data: { service } });
});

export const deleteMyService = asyncHandler(async (req, res) => {
  const service = await Service.findOne({ _id: req.validated.params.id, provider: req.user._id });
  if (!service) return res.status(404).json({ success: false, message: "Service not found." });
  service.status = "inactive";
  await service.save();
  return res.status(200).json({ success: true, message: "Service deactivated." });
});

export const moderateService = asyncHandler(async (req, res) => {
  const { status, rejectionReason } = req.validated.body;
  const service = await Service.findById(req.validated.params.id);
  if (!service) return res.status(404).json({ success: false, message: "Service not found." });
  if (status === "active") {
    const categoryIsActive = await Category.exists({ _id: service.category, isActive: true });
    if (!categoryIsActive) return res.status(409).json({ success: false, message: "The service category is inactive." });
  }
  service.status = status;
  service.rejectionReason = status === "rejected" ? rejectionReason : null;
  await service.save();
  await AdminAuditLog.create({
    actor: req.user._id,
    action: status === "active" ? "service.approved" : "service.rejected",
    targetType: "Service",
    targetId: service._id,
    metadata: { serviceTitle: service.title, providerId: service.provider, rejectionReason: service.rejectionReason }
  });
  return res.status(200).json({
    success: true,
    message: status === "active" ? "Service approved and published." : "Service rejected.",
    data: { service }
  });
});
