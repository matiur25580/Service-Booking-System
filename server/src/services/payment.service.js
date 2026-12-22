import { randomUUID } from "node:crypto";
import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import { razorpayRequest } from "../config/razorpay.js";

const toPaise = (rupees) => {
  const amount = Number(rupees);
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(Math.round(amount * 100)) || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    const error = new Error("This booking has an invalid payment amount.");
    error.statusCode = 400;
    throw error;
  }
  return Math.round(amount * 100);
};

export const createBookingPaymentOrder = async ({ bookingId, customerId }) => {
  const booking = await Booking.findOne({ _id: bookingId, customer: customerId });
  if (!booking) {
    const error = new Error("Booking not found.");
    error.statusCode = 404;
    throw error;
  }
  if (!["pending", "confirmed"].includes(booking.status)) {
    const error = new Error("Payment is not available for this booking.");
    error.statusCode = 409;
    throw error;
  }
  if (booking.currency !== "INR") {
    const error = new Error("Razorpay checkout is currently enabled for INR bookings only.");
    error.statusCode = 400;
    throw error;
  }

  const amountPaise = toPaise(booking.priceAmount);
  let payment = await Payment.findOne({ booking: booking._id });

  if (payment?.razorpayOrderId) {
    // Razorpay Orders can receive multiple payment attempts. Reuse the same
    // server-created order instead of generating a second chargeable order.
    return { payment, order: { id: payment.razorpayOrderId, amount: payment.amountPaise, currency: payment.currency } };
  }
  if (payment) {
    const error = new Error("A payment order is already being reconciled. Please retry later or contact support.");
    error.statusCode = 409;
    throw error;
  }

  const receipt = `sb_${booking._id.toString().slice(-12)}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  try {
    payment = await Payment.create({
      booking: booking._id,
      customer: customerId,
      amountPaise,
      currency: "INR",
      receipt,
      status: "creating"
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const concurrentPayment = await Payment.findOne({ booking: booking._id });
    if (concurrentPayment?.razorpayOrderId) {
      return {
        payment: concurrentPayment,
        order: {
          id: concurrentPayment.razorpayOrderId,
          amount: concurrentPayment.amountPaise,
          currency: concurrentPayment.currency
        }
      };
    }
    const conflict = new Error("A payment order is already being created. Please retry shortly.");
    conflict.statusCode = 409;
    throw conflict;
  }

  try {
    const order = await razorpayRequest("/orders", {
      method: "POST",
      body: {
        amount: amountPaise,
        currency: "INR",
        receipt,
        notes: { bookingId: booking._id.toString(), environment: process.env.NODE_ENV || "development" }
      }
    });

    payment.razorpayOrderId = order.id;
    payment.status = "created";
    await payment.save();
    return { payment, order };
  } catch (error) {
    // A timeout can occur after Razorpay created the order. Do not blindly create a
    // second order: retain an explicit unknown state for reconciliation by receipt.
    payment.status = "order_creation_unknown";
    payment.lastGatewayError = String(error.message).slice(0, 500);
    await payment.save();
    throw error;
  }
};

export const markPaymentCaptured = async ({ orderId, paymentEntity }) => {
  const payment = await Payment.findOne({ razorpayOrderId: orderId });
  if (!payment) return null;

  if (Number(paymentEntity.amount) !== payment.amountPaise || paymentEntity.currency !== payment.currency) {
    throw new Error("Gateway payment amount or currency does not match the stored booking.");
  }
  if (paymentEntity.order_id !== payment.razorpayOrderId) {
    throw new Error("Gateway payment order does not match the stored order.");
  }

  const booking = await Booking.findById(payment.booking);
  if (!booking) throw new Error("Payment booking no longer exists.");

  await Payment.updateOne(
    { _id: payment._id, status: { $nin: ["refund_pending", "refunded"] } },
    {
      $set: {
        razorpayPaymentId: paymentEntity.id,
        paymentMethod: paymentEntity.method || null,
        status: "captured",
        capturedAt: payment.capturedAt || new Date(),
        lastGatewayError: null
      }
    }
  );
  payment = await Payment.findById(payment._id);

  return { payment, booking };
};

export const initiateFullRefundForBooking = async (bookingId) => {
  const booking = await Booking.findById(bookingId);
  if (!booking || !["cancelled", "rejected"].includes(booking.status)) return { skipped: true };

  let payment = await Payment.findOne({ booking: booking._id });
  if (payment?.status === "refunded") return { payment, alreadyRefunded: true };
  if (!payment || !["captured", "refund_pending"].includes(payment.status) || !payment.razorpayPaymentId) {
    return { skipped: true, reason: "No captured payment is available to refund." };
  }

  const now = new Date();
  const leaseCutoff = new Date(now.getTime() - 120000);
  const idempotencyKey = payment.refundIdempotencyKey || randomUUID();
  const receipt = payment.refundReceipt || `rf_${payment._id.toString().slice(-20)}`;

  // Claim a single refund attempt atomically. Concurrent webhook deliveries and
  // booking-status retries cannot issue parallel refund requests.
  const claimFilter = payment.status === "captured"
    ? { _id: payment._id, status: "captured" }
    : {
        _id: payment._id,
        status: "refund_pending",
        $or: [
          { refundAttemptedAt: null },
          { refundAttemptedAt: { $lt: leaseCutoff } }
        ]
      };

  payment = await Payment.findOneAndUpdate(claimFilter, {
    $set: {
      status: "refund_pending",
      refundStatus: "pending",
      refundAttemptedAt: now,
      refundIdempotencyKey: idempotencyKey,
      refundReceipt: receipt
    }
  }, { new: true });

  if (!payment) {
    const latest = await Payment.findOne({ booking: booking._id });
    return { payment: latest, pending: true };
  }

  try {
    const refund = await razorpayRequest(`/payments/${payment.razorpayPaymentId}/refund`, {
      method: "POST",
      body: {
        amount: payment.amountPaise,
        receipt: payment.refundReceipt,
        notes: { bookingId: booking._id.toString(), reason: "booking_cancelled_or_rejected" }
      },
      headers: { "X-Refund-Idempotency": payment.refundIdempotencyKey }
    });

    await Payment.updateOne(
      {
        _id: payment._id,
        status: "refund_pending",
        refundIdempotencyKey: payment.refundIdempotencyKey
      },
      {
        $set: {
          refundId: refund.id || payment.refundId,
          refundStatus: refund.status === "processed" ? "processed" : "pending",
          status: refund.status === "processed" ? "refunded" : "refund_pending",
          ...(refund.status === "processed" ? { refundedAt: new Date() } : {}),
          lastGatewayError: null
        }
      }
    );
    const latest = await Payment.findById(payment._id);
    return { payment: latest, refund };
  } catch (error) {
    await Payment.updateOne(
      { _id: payment._id, status: "refund_pending", refundIdempotencyKey: payment.refundIdempotencyKey },
      {
        $set: {
          lastGatewayError: String(error.message).slice(0, 500),
          refundAttemptedAt: new Date(0)
        }
      }
    );
    throw error;
  }
};

export const reconcileCapturedPayment = async (orderId, paymentEntity) => {
  const result = await markPaymentCaptured({ orderId, paymentEntity });
  if (!result) return null;
  if (["cancelled", "rejected"].includes(result.booking.status)) {
    await initiateFullRefundForBooking(result.booking._id);
  }
  return result.payment;
};

export const refundBookingPaymentIfEligible = async (bookingId) => (
  initiateFullRefundForBooking(bookingId)
);

