import { jest } from "@jest/globals";
import { createPaymentSignature, verifyPaymentSignature, verifyWebhookSignature } from "../src/utils/razorpay-signatures.js";

describe("Razorpay signature verification", () => {
  const secret = "test_webhook_secret_not_a_real_credential";

  test("accepts a valid checkout signature", () => {
    const orderId = "order_test_123";
    const paymentId = "pay_test_456";
    const signature = createPaymentSignature(orderId, paymentId, secret);

    expect(verifyPaymentSignature({ orderId, paymentId, signature, secret })).toBe(true);
  });

  test("rejects tampered checkout fields and malformed signatures", () => {
    const signature = createPaymentSignature("order_test_123", "pay_test_456", secret);

    expect(verifyPaymentSignature({
      orderId: "order_test_123",
      paymentId: "pay_attacker",
      signature,
      secret
    })).toBe(false);
    expect(verifyPaymentSignature({
      orderId: "order_test_123",
      paymentId: "pay_test_456",
      signature: "not-a-signature",
      secret
    })).toBe(false);
  });

  test("accepts the exact raw webhook body", () => {
    const rawBody = Buffer.from('{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_test"}}}}');
    const signature = createPaymentSignature("ignored", "ignored", secret);
    const webhookSignature = (await import("node:crypto")).createHmac("sha256", secret).update(rawBody).digest("hex");

    expect(verifyWebhookSignature({ rawBody, signature: webhookSignature, secret })).toBe(true);
    expect(verifyWebhookSignature({ rawBody: Buffer.from(rawBody.toString() + " "), signature: webhookSignature, secret })).toBe(false);
    expect(verifyWebhookSignature({ rawBody: rawBody.toString(), signature: webhookSignature, secret })).toBe(false);
    expect(signature).toHaveLength(64);
  });
});
