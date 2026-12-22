import AdminAuditLog from "../models/AdminAuditLog.js";
import NotificationOutboxEvent from "../models/NotificationOutboxEvent.js";
import { getNotificationQueueSnapshot, replayDeadLetterOutboxEvent } from "../queues/booking-notifications.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const getNotificationQueueHealth = asyncHandler(async (req, res) => {
  const snapshot = await getNotificationQueueSnapshot();
  return res.status(200).json({ success: true, data: snapshot });
});

export const listNotificationDeadLetters = asyncHandler(async (req, res) => {
  const page = Number(req.validated.query.page);
  const limit = Number(req.validated.query.limit);
  const filter = { status: "dead_letter" };

  const [events, total] = await Promise.all([
    NotificationOutboxEvent.find(filter)
      .select("eventName status attempts lastError createdAt updatedAt recipientIds")
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    NotificationOutboxEvent.countDocuments(filter)
  ]);

  const safeEvents = events.map(({ recipientIds, ...event }) => ({
    ...event,
    recipientCount: recipientIds?.length || 0
  }));

  return res.status(200).json({
    success: true,
    data: {
      events: safeEvents,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    }
  });
});

export const replayNotificationDeadLetter = asyncHandler(async (req, res) => {
  let event;
  try {
    event = await replayDeadLetterOutboxEvent(req.validated.params.id);
  } catch (error) {
    if (error.code === "NOTIFICATION_QUEUE_UNAVAILABLE") {
      return res.status(503).json({ success: false, message: "Notification queue is unavailable; no replay was scheduled." });
    }
    throw error;
  }

  if (!event) {
    return res.status(409).json({
      success: false,
      message: "This event is no longer in dead-letter state or has already been replayed."
    });
  }

  await AdminAuditLog.create({
    actor: req.user._id,
    action: "notification_outbox.replay_requested",
    targetType: "NotificationOutboxEvent",
    targetId: event._id,
    metadata: { eventName: event.eventName, attempts: event.attempts }
  });

  return res.status(202).json({
    success: true,
    message: "Dead-letter notification replay scheduled.",
    data: { id: event._id, status: "pending" }
  });
});
