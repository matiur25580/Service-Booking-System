import { getRefundIntegrityError } from "../src/utils/payment-integrity.js";

describe("Razorpay refund integrity", () => {
  const payment = {
    razorpayPaymentId: "pay_test_123",
    amountPaise: 259900,
    currency: "INR",
    refundId: null,
    refundStatus: "pending"
  };
  const refund = {
    id: "rfnd_test_123",
    payment_id: "pay_test_123",
    amount: 259900,
    currency: "INR",
    status: "processed"
  };

  test("accepts a full refund matching the captured payment", () => {
    expect(getRefundIntegrityError({ refund, payment })).toBeNull();
  });

  test.each([
    ["payment mismatch", { ...refund, payment_id: "pay_other" }],
    ["partial or inflated amount", { ...refund, amount: 259899 }],
    ["currency mismatch", { ...refund, currency: "USD" }],
    ["unknown status", { ...refund, status: "created" }],
    ["missing refund ID", { ...refund, id: "" }]
  ])("rejects %s", (_label, invalidRefund) => {
    expect(getRefundIntegrityError({ refund: invalidRefund, payment })).toBeTruthy();
  });

  test("allows a new provider refund ID only after a failed attempt", () => {
    expect(getRefundIntegrityError({
      refund,
      payment: { ...payment, refundId: "rfnd_old", refundStatus: "failed" }
    })).toBeNull();
    expect(getRefundIntegrityError({
      refund,
      payment: { ...payment, refundId: "rfnd_old", refundStatus: "pending" }
    })).toMatch(/conflicts/);
  });
});
