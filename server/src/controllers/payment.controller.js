import { randomUUID } from "node:crypto";
import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import RazorpayWebhookEvent from "../models/RazorpayWebhookEvent.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { getRazorpayKeyId, razorpayRequest } from "../config/razorpay.js";
import { verifyPaymentSignature, verifyWebhookSignature } from "../utils/razorpay-signatures.js";
import { getRefundIntegrityError } from "../utils/payment-integrity.js";
import {
  createBookingPaymentOrder,
  initiateFullRefundForBooking,
  reconcileCapturedPayment
} from "../services/payment.service.js";

export const createPaymentOrder = asyncHandler(async (req, res) => {
  const result = await createBookingPaymentOrder({
    bookingId: req.validated.params.bookingId,
    customerId: req.user._id
  });
  return res.status(200).json({
    success: true,
    data: {
      keyId: getRazorpayKeyId(),
      order: { id: result.order.id, amount: result.order.amount, currency: result.order.currency },
      payment: { status: result.payment.status }
    }
  });
});

export const verifyCheckoutPayment = asyncHandler(async (req, res) => {
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.validated.body;
  const payment = await Payment.findOne({ razorpayOrderId: orderId, customer: req.user._id });
  if (!payment) return res.status(404).json({ success: false, message: "Payment order not found." });

  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!verifyPaymentSignature({ orderId: payment.razorpayOrderId, paymentId, signature, secret })) {
    return res.status(400).json({ success: false, message: "Payment signature verification failed." });
  }

  const gatewayPayment = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`);
  if (gatewayPayment.order_id !== payment.razorpayOrderId
    || Number(gatewayPayment.amount) !== payment.amountPaise
    || gatewayPayment.currency !== payment.currency) {
    return res.status(409).json({ success: false, message: "Gateway payment does not match this booking." });
  }

  if (gatewayPayment.status === "captured") {
    await reconcileCapturedPayment(payment.razorpayOrderId, gatewayPayment);
  } else if (gatewayPayment.status === "authorized") {
    await Payment.updateOne(
      { _id: payment._id, status: { $in: ["created", "authorized", "failed"] } },
      { $set: { razorpayPaymentId: paymentId, status: "authorized" } }
    );
  } else if (gatewayPayment.status === "failed") {
    await Payment.updateOne(
      {
        _id: payment._id,
        status: { $in: ["created", "authorized", "failed"] },
        $or: [{ razorpayPaymentId: null }, { razorpayPaymentId: paymentId }]
      },
      { $set: { razorpayPaymentId: paymentId, status: "failed" } }
    );
  }

  const latest = await Payment.findById(payment._id).select("status refundStatus amountPaise currency");
  return res.status(200).json({
    success: true,
    message: ["captured", "refund_pending", "refunded"].includes(latest.status)
      ? "Payment capture verified. Current refund status is reflected below."
      : "Payment signature verified; final capture confirmation is pending.",
    data: { payment: latest }
  });
});

export const getBookingPayment = asyncHandler(async (req, res) => {
  const booking = await Booking.findOne({ _id: req.validated.params.bookingId, customer: req.user._id }).select("_id");
  if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
  const payment = await Payment.findOne({ booking: booking._id })
    .select("status refundStatus amountPaise currency razorpayOrderId refundId updatedAt")
    .lean();
  return res.status(200).json({ success: true, data: { payment } });
});

export const retryBookingRefund = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.validated.params.bookingId);
  if (!booking || !["cancelled", "rejected"].includes(booking.status)) {
    return res.status(409).json({ success: false, message: "Only cancelled or rejected bookings can be refunded." });
  }
  const result = await initiateFullRefundForBooking(booking._id);
  return res.status(202).json({ success: true, message: "Refund reconciliation requested.", data: result });
});

const WEBHOOK_PROCESSING_LEASE_MS = 5 * 60 * 1000;

export const receiveRazorpayWebhook = asyncHandler(async (req, res) => {
  const eventId = req.get("x-razorpay-event-id")?.trim();
  const signature = req.get("x-razorpay-signature");
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

  if (!eventId || eventId.length > 255
    || !verifyWebhookSignature({ rawBody: req.rawBody, signature, secret })) {
    return res.status(400).json({ success: false, message: "Invalid Razorpay webhook signature or event ID." });
  }

  let payload;
  try {
    payload = JSON.parse(req.rawBody.toString("utf8"));
  } catch {
    return res.status(400).json({ success: false, message: "Invalid webhook JSON." });
  }
  if (!payload?.event || typeof payload.event !== "string") {
    return res.status(400).json({ success: false, message: "Invalid webhook event." });
  }

  let event = await RazorpayWebhookEvent.findOne({ eventId });
  if (!event) {
    try {
      event = await RazorpayWebhookEvent.create({ eventId, eventName: payload.event, status: "received" });
    } catch (error) {
      if (error.code !== 11000) throw error;
      event = await RazorpayWebhookEvent.findOne({ eventId });
    }
  }
  if (!event) {
    const error = new Error("Webhook event could not be persisted.");
    error.statusCode = 503;
    throw error;
  }
  if (event.eventName !== payload.event) {
    return res.status(409).json({ success: false, message: "Webhook event ID was already used for a different event." });
  }
  if (event.status === "processed") {
    return res.status(200).json({ success: true, duplicate: true });
  }

  const now = new Date();
  const processingToken = randomUUID();
  const staleBefore = new Date(now.getTime() - WEBHOOK_PROCESSING_LEASE_MS);
  const claimedEvent = await RazorpayWebhookEvent.findOneAndUpdate({
    _id: event._id,
    $or: [
      { status: { $in: ["received", "failed"] } },
      { status: "processing", processingStartedAt: { $lte: staleBefore } },
      { status: "processing", processingStartedAt: null }
    ]
  }, {
    $set: {
      status: "processing",
      processingStartedAt: now,
      processingToken,
      lastError: null
    },
    $inc: { attempts: 1 }
  }, { new: true });

  if (!claimedEvent) {
    const current = await RazorpayWebhookEvent.findById(event._id);
    if (current?.status === "processed") {
      return res.status(200).json({ success: true, duplicate: true });
    }
    if (current?.status === "processing") {
      res.set("Retry-After", "30");
      return res.status(503).json({
        success: false,
        duplicate: true,
        processing: true,
        message: "This webhook event is already being processed. Retry delivery shortly."
      });
    }
    return res.status(503).json({ success: false, message: "Webhook event could not be claimed; retry delivery." });
  }

  const claim = { _id: claimedEvent._id, status: "processing", processingToken };

  try {
    if (payload.event === "payment.captured" || payload.event === "order.paid") {
      const entity = payload.payload?.payment?.entity;
      if (!entity?.order_id || !entity?.id) throw new Error("Captured payment entity is missing.");
      await reconcileCapturedPayment(entity.order_id, entity);
    } else if (payload.event === "payment.authorized") {
      const entity = payload.payload?.payment?.entity;
      if (entity?.order_id) {
        await Payment.updateOne(
          { razorpayOrderId: entity.order_id, status: { $in: ["created", "failed"] } },
          { $set: { status: "authorized", razorpayPaymentId: entity.id || null } }
        );
      }
    } else if (payload.event === "payment.failed") {
      const entity = payload.payload?.payment?.entity;
      if (entity?.order_id) {
        await Payment.updateOne(
          {
            razorpayOrderId: entity.order_id,
            status: { $in: ["created", "authorized", "failed"] },
            $or: [{ razorpayPaymentId: null }, { razorpayPaymentId: entity.id }]
          },
          { $set: { status: "failed", razorpayPaymentId: entity.id || null } }
        );
      }
    } else if (payload.event === "refund.processed") {
      const refund = payload.payload?.refund?.entity;
      if (refund?.id) {
        const payment = await Payment.findOne({ razorpayPaymentId: refund.payment_id });
        if (payment) {
          const integrityError = getRefundIntegrityError({ refund, payment });
          if (integrityError) {
            const error = new Error(integrityError);
            error.statusCode = 503;
            throw error;
          }
          const update = await Payment.updateOne(
            {
              _id: payment._id,
              razorpayPaymentId: refund.payment_id,
              status: { $in: ["refund_pending", "refunded"] },
              $or: [{ refundId: null }, { refundId: refund.id }, { refundStatus: "failed" }]
            },
            {
              $set: {
                refundId: refund.id,
                refundStatus: refund.status,
                status: refund.status === "processed" ? "refunded" : "refund_pending",
                ...(refund.status === "processed" ? { refundedAt: new Date() } : {})
              }
            }
          );
          if (update.matchedCount !== 1) {
            const error = new Error("Refund does not match an active refund attempt.");
            error.statusCode = 503;
            throw error;
          }
        }
      }
    }

    const completed = await RazorpayWebhookEvent.updateOne(claim, {
      $set: { status: "processed", processedAt: new Date(), lastError: null },
      $unset: { processingStartedAt: 1, processingToken: 1 }
    });
    if (completed.modifiedCount !== 1) {
      const error = new Error("Webhook processing lease was lost before completion.");
      error.statusCode = 503;
      throw error;
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    await RazorpayWebhookEvent.updateOne(claim, {
      $set: { status: "failed", lastError: String(error.message).slice(0, 500) },
      $unset: { processingStartedAt: 1, processingToken: 1 }
    });
    throw error;
  }
});
