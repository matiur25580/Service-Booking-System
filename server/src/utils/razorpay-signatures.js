import { createHmac, timingSafeEqual } from "node:crypto";

const safeHexEqual = (expectedHex, suppliedHex) => {
  if (typeof suppliedHex !== "string" || !/^[a-f0-9]{64}$/i.test(suppliedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const supplied = Buffer.from(suppliedHex, "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
};

export const createPaymentSignature = (orderId, paymentId, secret) => (
  createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex")
);

export const verifyPaymentSignature = ({ orderId, paymentId, signature, secret }) => {
  if (!orderId || !paymentId || !secret) return false;
  return safeHexEqual(createPaymentSignature(orderId, paymentId, secret), signature);
};

export const verifyWebhookSignature = ({ rawBody, signature, secret }) => {
  if (!Buffer.isBuffer(rawBody) || !secret || typeof signature !== "string") return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeHexEqual(expected, signature);
};
