import { Router } from "express";
import { updateProviderLocation, getBookingLocation } from "../controllers/booking-location.controller.js";
import {
  createBooking,
  listMyBookings,
  updateBookingStatus,
  updateProviderLocation,
  getBookingLocation
} from "../controllers/booking.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import {
  bookingCreateSchema,
  bookingListSchema,
  bookingStatusSchema,
  bookingLocationSchema
} from "../validators/booking.validators.js";
import { bookingIdSchema } from "../validators/booking-id.validators.js";

const router = Router();

router.use(authenticate);
router.get("/mine", authorize("customer", "provider"), validate(bookingListSchema), listMyBookings);
router.post("/", authorize("customer"), validate(bookingCreateSchema), createBooking);
router.patch("/:id/status", authorize("customer", "provider"), validate(bookingStatusSchema), updateBookingStatus);
router.put("/:id/location", authorize("provider"), validate(bookingLocationSchema), updateProviderLocation);
router.get("/:id/location", authorize("customer"), validate(bookingIdSchema), getBookingLocation);

export default router;
