import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const DEFAULT_PREFERENCES = { realtimeBookingToasts: true };

export const getNotificationPreferences = asyncHandler(async (req, res) => {
  const preferences = {
    ...DEFAULT_PREFERENCES,
    ...(req.user.notificationPreferences?.toObject?.() || req.user.notificationPreferences || {})
  };
  return res.status(200).json({ success: true, data: { preferences } });
});

export const updateNotificationPreferences = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: { "notificationPreferences.realtimeBookingToasts": req.validated.body.realtimeBookingToasts } },
    { new: true, runValidators: true }
  ).select("notificationPreferences").lean();

  if (!user) return res.status(404).json({ success: false, message: "Account not found." });
  const preferences = {
    ...DEFAULT_PREFERENCES,
    ...(user.notificationPreferences || {})
  };
  return res.status(200).json({
    success: true,
    message: "Notification preferences updated.",
    data: { preferences }
  });
});

export const listMyNotifications = asyncHandler(async (req, res) => {
  const { page, limit, unreadOnly } = req.validated.query;
  const filter = { recipient: req.user._id };
  if (unreadOnly === "true") filter.readAt = null;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: req.user._id, readAt: null })
  ]);

  return res.status(200).json({
    success: true,
    data: { notifications, unreadCount, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }
  });
});

export const getUnreadNotificationCount = asyncHandler(async (req, res) => {
  const unreadCount = await Notification.countDocuments({ recipient: req.user._id, readAt: null });
  return res.status(200).json({ success: true, data: { unreadCount } });
});

export const markNotificationAsRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.validated.params.id, recipient: req.user._id, readAt: null },
    { $set: { readAt: new Date() } },
    { new: true }
  ).lean();

  if (notification) {
    return res.status(200).json({ success: true, message: "Notification marked as read.", data: { notification } });
  }

  const existing = await Notification.findOne({ _id: req.validated.params.id, recipient: req.user._id }).lean();
  if (!existing) return res.status(404).json({ success: false, message: "Notification not found." });

  return res.status(200).json({
    success: true, message: "Notification was already read.", data: { notification: existing }
  });
});

export const markAllNotificationsAsRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany(
    { recipient: req.user._id, readAt: null },
    { $set: { readAt: new Date() } }
  );
  return res.status(200).json({
    success: true, message: "Unread notifications marked as read.",
    data: { modifiedCount: result.modifiedCount }
  });
});
