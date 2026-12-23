import { Router } from "express";
import {
  createAvailability,
  listPublicAvailability,
  listMyAvailability,
  deleteAvailability
} from "../controllers/availability.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import {
  availabilityCreateSchema,
  availabilityListSchema,
  availabilityIdSchema
} from "../validators/booking.validators.js";

const router = Router();

router.get("/", validate(availabilityListSchema), listPublicAvailability);
router.get("/mine", authenticate, authorize("provider"), listMyAvailability);
router.post("/", authenticate, authorize("provider"), validate(availabilityCreateSchema), createAvailability);
router.delete("/:id", authenticate, authorize("provider"), validate(availabilityIdSchema), deleteAvailability);

export default router;
