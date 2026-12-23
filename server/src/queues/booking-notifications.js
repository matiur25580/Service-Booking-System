import { Queue, Worker } from "bullmq";
import mongoose from "mongoose";
import AdminAuditLog from "../models/AdminAuditLog.js";
import IORedis from "ioredis";
import NotificationOutboxEvent from "../models/NotificationOutboxEvent.js";
import { getUserRoom } from "../realtime/socket.js";
import { setNotificationQueueMetrics, recordNotificationJobFailure } from "../observability/metrics.js";

const QUEUE_NAME = "booking-notifications";
const POLL_INTERVAL_MS = 15000;
const MAX_BATCH_SIZE = 100;

let queue;
let worker;
let queueConnection;
let workerConnection;
let poller;

const createConnection = () => new IORedis(process.env.REDIS_URL, {
  maxRetriesPerRequest: null,
  retryStrategy: (retries) => Math.min(retries * 250, 5000)
});

const deliverOutboxEvent = async (io, outboxId) => {
  const event = await NotificationOutboxEvent.findOne({ _id: outboxId, status: "pending" });
  if (!event || event.status === "delivered") return;

  try {
    for (const recipientId of event.recipientIds) {
      io.to(getUserRoom(recipientId)).emit(event.eventName, event.payload);
    }

    await NotificationOutboxEvent.updateOne(
      { _id: event._id, status: "pending" },
      {
        $set: { status: "delivered", deliveredAt: new Date(), lastError: null },
        $inc: { attempts: 1 }
      }
    );
  } catch (error) {
    await NotificationOutboxEvent.updateOne(
      { _id: event._id, status: "pending" },
      { $set: { lastError: String(error.message).slice(0, 1000) }, $inc: { attempts: 1 } }
    );
    throw error;
  }
};

export const enqueueOutboxEvent = async (outboxId) => {
  if (!queue) return false;

  await queue.add("deliver-booking-event", { outboxId: outboxId.toString() }, {
    jobId: `booking-outbox-${outboxId.toString()}`,
    attempts: 5,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: { age: 3600, count: 1000 },
    removeOnFail: { age: 604800, count: 5000 }
  });
  return true;
};

const enqueuePendingEvents = async () => {
  if (!queue) return;
  const pending = await NotificationOutboxEvent.find({ status: "pending" })
    .sort({ createdAt: 1 })
    .limit(MAX_BATCH_SIZE)
    .select("_id")
    .lean();

  for (const event of pending) {
    try {
      const jobId = `booking-outbox-${event._id.toString()}`;
      const existingJob = await queue.getJob(jobId);
      if (existingJob) {
        const state = await existingJob.getState();
        if (state === "failed" && existingJob.attemptsMade >= (existingJob.opts.attempts || 1)) {
          await NotificationOutboxEvent.updateOne(
            { _id: event._id, status: "pending" },
            {
              $set: {
                status: "dead_letter",
                lastError: String(existingJob.failedReason || "Notification delivery retries exhausted.").slice(0, 1000)
              }
            }
          );
        }
        continue;
      }
      await enqueueOutboxEvent(event._id);
    } catch (error) {
      console.error("Unable to enqueue notification outbox event:", error.message);
    }
  }
};

export const refreshNotificationQueueMetrics = async () => {
  const states = ["waiting", "active", "delayed", "failed", "completed", "paused"];
  const [jobCounts, pending, delivered, deadLetter, oldestPending] = await Promise.all([
    queue ? queue.getJobCounts(...states) : Promise.resolve({}),
    NotificationOutboxEvent.countDocuments({ status: "pending" }),
    NotificationOutboxEvent.countDocuments({ status: "delivered" }),
    NotificationOutboxEvent.countDocuments({ status: "dead_letter" }),
    NotificationOutboxEvent.findOne({ status: "pending" }).sort({ createdAt: 1 }).select("createdAt").lean()
  ]);

  setNotificationQueueMetrics({
    jobs: jobCounts,
    outbox: { pending, delivered, dead_letter: deadLetter },
    oldestPendingAgeSeconds: oldestPending
      ? Math.max(0, (Date.now() - new Date(oldestPending.createdAt).getTime()) / 1000)
      : 0
  });

  return { jobs: jobCounts, outbox: { pending, delivered, dead_letter: deadLetter } };
};

export const getNotificationQueueSnapshot = async () => ({
  configured: Boolean(queue),
  ready: Boolean(worker && queue),
  ...(await refreshNotificationQueueMetrics())
});

export const replayDeadLetterOutboxEvent = async (outboxId, actorId) => {
  if (!queue || !worker) {
    const error = new Error("Notification queue is not configured or ready.");
    error.code = "NOTIFICATION_QUEUE_UNAVAILABLE";
    throw error;
  }
  if (!actorId) throw new Error("An administrator actor is required to audit notification replay.");

  // Claim the event and persist the audit intent atomically. The MongoDB transaction
  // ends before any Redis/BullMQ side effect is attempted.
  const session = await mongoose.startSession();
  let event = null;
  try {
    await session.withTransaction(async () => {
      event = await NotificationOutboxEvent.findOneAndUpdate(
        { _id: outboxId, status: "dead_letter" },
        { $set: { status: "pending", lastError: null } },
        { new: true, session }
      );
      if (!event) return;

      await AdminAuditLog.create([{
        actor: actorId,
        action: "notification_outbox.replay_requested",
        targetType: "NotificationOutboxEvent",
        targetId: event._id,
        metadata: { eventName: event.eventName, attempts: event.attempts }
      }], { session });
    });
  } finally {
    await session.endSession();
  }
  if (!event) return null;

  // Only failures in the actual queue scheduling operation may compensate the
  // state transition. Metrics are best-effort and must never cancel a queued job.
  try {
    const jobId = `booking-outbox-${event._id.toString()}`;
    const existingJob = await queue.getJob(jobId);
    if (existingJob) {
      const state = await existingJob.getState();
      if (state === "failed") {
        await existingJob.retry("failed");
      } else if (state === "completed") {
        await existingJob.remove();
        await enqueueOutboxEvent(event._id);
      }
    } else {
      await enqueueOutboxEvent(event._id);
    }
  } catch (error) {
    await NotificationOutboxEvent.updateOne(
      { _id: event._id, status: "pending" },
      { $set: { status: "dead_letter", lastError: String(error.message).slice(0, 1000) } }
    );
    throw error;
  }

  try {
    await refreshNotificationQueueMetrics();
  } catch (error) {
    console.error("Notification replay scheduled, but queue metrics refresh failed:", error.message);
  }
  return event;
};

export const publishOutboxEvent = async (io, outboxId) => {
  if (queue) {
    try {
      await enqueueOutboxEvent(outboxId);
      return;
    } catch (error) {
      // The durable MongoDB outbox record is retried by the recovery poller.
      console.error("Notification enqueue failed; event remains pending:", error.message);
      return;
    }
  }

  // Unit/API tests may run without a Socket.IO transport; keep the durable record pending.
  if (!io) return;
  // Single-process development fallback preserves the existing realtime behavior.
  await deliverOutboxEvent(io, outboxId);
};

export const startBookingNotificationQueue = async (io) => {
  if (!process.env.REDIS_URL) return null;
  if (worker) return { close: closeBookingNotificationQueue };

  queueConnection = createConnection();
  workerConnection = createConnection();
  queue = new Queue(QUEUE_NAME, { connection: queueConnection });
  queue.on("error", (error) => {
    console.error("Booking notification queue error:", error.message);
  });

  worker = new Worker(
    QUEUE_NAME,
    async (job) => deliverOutboxEvent(io, job.data.outboxId),
    {
      connection: workerConnection,
      concurrency: 10,
      limiter: { max: 100, duration: 1000 }
    }
  );

  worker.on("failed", (job, error) => {
    recordNotificationJobFailure();
    console.error("Booking notification job failed:", {
      jobId: job?.id,
      attemptsMade: job?.attemptsMade,
      message: error.message
    });
    if (job && job.attemptsMade >= (job.opts.attempts || 1)) {
      NotificationOutboxEvent.updateOne(
        { _id: job.data.outboxId, status: "pending" },
        {
          $set: {
            status: "dead_letter",
            lastError: String(error.message).slice(0, 1000)
          }
        }
      ).catch((updateError) => {
        console.error("Unable to mark notification outbox event as dead letter:", updateError.message);
      });
    }
  });
  worker.on("error", (error) => {
    console.error("Booking notification worker error:", error.message);
  });

  await Promise.all([queue.waitUntilReady(), worker.waitUntilReady()]);
  await enqueuePendingEvents();
  await refreshNotificationQueueMetrics();

  poller = setInterval(() => {
    Promise.all([enqueuePendingEvents(), refreshNotificationQueueMetrics()]).catch((error) => {
      console.error("Notification outbox recovery or metrics refresh failed:", error.message);
    });
  }, POLL_INTERVAL_MS);
  poller.unref?.();

  return { close: closeBookingNotificationQueue };
};

export const closeBookingNotificationQueue = async () => {
  if (poller) clearInterval(poller);
  poller = undefined;

  await Promise.allSettled([
    worker?.close(),
    queue?.close(),
    workerConnection?.quit(),
    queueConnection?.quit()
  ]);

  worker = undefined;
  queue = undefined;
  workerConnection = undefined;
  queueConnection = undefined;
};
