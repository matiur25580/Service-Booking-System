import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import {
  createPaymentOrder,
  verifyCheckoutPayment,
  getBookingPayment,
  retryBookingRefund,
  receiveRazorpayWebhook
} from "../controllers/payment.controller.js";

const router = Router();
const bookingParams = z.object({
  body: z.object({}),
  params: z.object({ bookingId: z.string().regex(/^[a-f\d]{24}$/i) }),
  query: z.object({})
});
const verifySchema = z.object({
  body: z.object({
    razorpay_order_id: z.string().min(1).max(100),
    razorpay_payment_id: z.string().min(1).max(100),
    razorpay_signature: z.string().regex(/^[a-f\d]{64}$/i)
  }),
  params: z.object({}),
  query: z.object({})
});

// Public endpoint authenticated by Razorpay's HMAC signature, not by a user token.
router.post("/webhook", receiveRazorpayWebhook);
router.use(authenticate);
router.post("/bookings/:bookingId/order", authorize("customer"), validate(bookingParams), createPaymentOrder);
router.get("/bookings/:bookingId", authorize("customer"), validate(bookingParams), getBookingPayment);
router.post("/verify", authorize("customer"), validate(verifySchema), verifyCheckoutPayment);
router.post("/admin/bookings/:bookingId/refund/retry", authorize("admin"), validate(bookingParams), retryBookingRefund);

export default router;
