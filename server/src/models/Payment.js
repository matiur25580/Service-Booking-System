import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, unique: true, index: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  amountPaise: { type: Number, required: true, min: 1 },
  currency: { type: String, required: true, uppercase: true, enum: ["INR"] },
  provider: { type: String, enum: ["razorpay"], default: "razorpay", required: true },
  status: {
    type: String,
    enum: ["creating", "order_creation_unknown", "created", "authorized", "captured", "failed", "refund_pending", "refunded"],
    default: "creating",
    index: true
  },
  receipt: { type: String, required: true, unique: true },
  razorpayOrderId: { type: String, unique: true, sparse: true },
  razorpayPaymentId: { type: String, unique: true, sparse: true },
  paymentMethod: { type: String, default: null },
  capturedAt: { type: Date, default: null },
  refundId: { type: String, default: null, index: true },
  refundStatus: { type: String, enum: ["not_requested", "pending", "processed", "failed"], default: "not_requested" },
  refundReceipt: { type: String, default: null },
  refundIdempotencyKey: { type: String, default: null },
  refundAttemptedAt: { type: Date, default: null },
  refundedAt: { type: Date, default: null },
  lastGatewayError: { type: String, maxlength: 500, default: null }
}, { timestamps: true });

paymentSchema.index({ status: 1, updatedAt: 1 });

const Payment = mongoose.model("Payment", paymentSchema);
export default Payment;
