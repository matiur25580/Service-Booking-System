import Booking from "../models/Booking.js";
import AdminAuditLog from "../models/AdminAuditLog.js";
import Review from "../models/Review.js";
import Service from "../models/Service.js";
import User from "../models/User.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const getAdminDashboard = asyncHandler(async (req, res) => {
  const [
    totalUsers, customers, providers, activeServices, pendingServices,
    totalBookings, pendingBookings, completedBookings, totalReviews,
    recentBookings, pendingServiceList, reviewSummary, pendingVerifications
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: "customer" }),
    User.countDocuments({ role: "provider" }),
    Service.countDocuments({ status: "active" }),
    Service.countDocuments({ status: "pending_review" }),
    Booking.countDocuments(),
    Booking.countDocuments({ status: "pending" }),
    Booking.countDocuments({ status: "completed" }),
    Review.countDocuments(),
    Booking.find().populate({ path: "service", select: "title" }).populate({ path: "customer", select: "name" }).populate({ path: "provider", select: "name" }).sort({ createdAt: -1 }).limit(8).lean(),
    Service.find({ status: "pending_review" }).populate({ path: "provider", select: "name email providerVerificationStatus providerVerificationExpiresAt" }).populate({ path: "category", select: "name" }).sort({ createdAt: 1 }).limit(20).lean(),
    Review.aggregate([{ $group: { _id: null, averageRating: { $avg: "$rating" } } }]),
    User.countDocuments({ role: "provider", providerVerificationStatus: "pending" })
  ]);

  return res.status(200).json({
    success: true,
    data: {
      stats: {
        totalUsers, customers, providers, activeServices, pendingServices,
        totalBookings, pendingBookings, completedBookings, totalReviews,
        pendingVerifications,
        averageRating: reviewSummary[0]?.averageRating || 0
      },
      recentBookings,
      pendingServiceList
    }
  });
});

export const listAdminUsers = asyncHandler(async (req, res) => {
  const page = Number(req.validated.query.page);
  const limit = Number(req.validated.query.limit);
  const role = req.validated.query.role;
  const filter = role ? { role } : {};
  const [users, total] = await Promise.all([
    User.find(filter).select("name email role isActive providerVerificationStatus providerVerificationExpiresAt createdAt").sort({ createdAt: -1 })
      .skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter)
  ]);
  return res.status(200).json({
    success: true,
    data: { users, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }
  });
});

export const listAdminAuditLogs = asyncHandler(async (req, res) => {
  const page = Number(req.validated.query.page);
  const limit = Number(req.validated.query.limit);
  const [logs, total] = await Promise.all([
    AdminAuditLog.find()
      .populate({ path: "actor", select: "name email" })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AdminAuditLog.countDocuments()
  ]);
  return res.status(200).json({
    success: true,
    data: { logs, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }
  });
});
