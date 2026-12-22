import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import NotificationOutboxEvent from "../models/NotificationOutboxEvent.js";
import { getUserRoom } from "../realtime/socket.js";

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
  const event = await NotificationOutboxEvent.findById(outboxId);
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

  poller = setInterval(() => {
    enqueuePendingEvents().catch((error) => {
      console.error("Notification outbox recovery scan failed:", error.message);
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
