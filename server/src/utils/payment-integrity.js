export const getRefundIntegrityError = ({ refund, payment }) => {
  if (!refund || typeof refund.id !== "string" || !refund.id.trim()) {
    return "Refund entity is missing a valid refund ID.";
  }
  if (!payment || refund.payment_id !== payment.razorpayPaymentId) {
    return "Refund does not reference the stored Razorpay payment.";
  }
  if (!Number.isSafeInteger(Number(refund.amount)) || Number(refund.amount) !== payment.amountPaise) {
    return "Refund amount does not match the captured payment amount.";
  }
  if (refund.currency !== payment.currency) {
    return "Refund currency does not match the captured payment currency.";
  }
  if (!["pending", "processed", "failed"].includes(refund.status)) {
    return "Refund has an unsupported gateway status.";
  }
  if (payment.refundId && payment.refundId !== refund.id && payment.refundStatus !== "failed") {
    return "Refund ID conflicts with the active refund record.";
  }
  return null;
};
