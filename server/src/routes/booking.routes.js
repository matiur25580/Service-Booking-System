import { Router } from "express";
import {
  createBooking,
  listMyBookings,
  updateBookingStatus
} from "../controllers/booking.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import {
  bookingCreateSchema,
  bookingListSchema,
  bookingStatusSchema
} from "../validators/booking.validators.js";

const router = Router();

router.use(authenticate);
router.get("/mine", authorize("customer", "provider"), validate(bookingListSchema), listMyBookings);
router.post("/", authorize("customer"), validate(bookingCreateSchema), createBooking);
router.patch("/:id/status", authorize("customer", "provider"), validate(bookingStatusSchema), updateBookingStatus);

export default router;
