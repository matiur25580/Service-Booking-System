import { Router } from "express";
import { updateProviderLocation, getBookingLocation, clearProviderLocation } from "../controllers/booking-location.controller.js";
import {
  createBooking,
  listMyBookings,
  updateBookingStatus,
  requestBookingReschedule,
  respondToBookingReschedule,
  withdrawBookingReschedule
} from "../controllers/booking.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { providerLocationRateLimit } from "../middlewares/provider-location-rate-limit.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import {
  bookingCreateSchema,
  bookingListSchema,
  bookingStatusSchema,
  bookingRescheduleCreateSchema,
  bookingRescheduleRespondSchema,
  bookingLocationSchema
} from "../validators/booking.validators.js";
import { bookingIdSchema } from "../validators/booking-id.validators.js";

const router = Router();

router.use(authenticate);
router.get("/mine", authorize("customer", "provider"), validate(bookingListSchema), listMyBookings);
router.post("/", authorize("customer"), validate(bookingCreateSchema), createBooking);
router.patch("/:id/status", authorize("customer", "provider"), validate(bookingStatusSchema), updateBookingStatus);
router.post("/:id/reschedule", authorize("customer"), validate(bookingRescheduleCreateSchema), requestBookingReschedule);
router.patch("/:id/reschedule", authorize("provider"), validate(bookingRescheduleRespondSchema), respondToBookingReschedule);
router.delete("/:id/reschedule", authorize("customer"), validate(bookingIdSchema), withdrawBookingReschedule);
router.put("/:id/location", authorize("provider"), providerLocationRateLimit, validate(bookingLocationSchema), updateProviderLocation);
router.delete("/:id/location", authorize("provider"), validate(bookingIdSchema), clearProviderLocation);
router.get("/:id/location", authorize("customer"), validate(bookingIdSchema), getBookingLocation);

export default router;
