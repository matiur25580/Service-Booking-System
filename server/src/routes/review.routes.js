import { Router } from "express";
import { createReview, listReviews } from "../controllers/review.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import { reviewCreateSchema, reviewListSchema } from "../validators/review.validators.js";

const router = Router();

router.get("/", validate(reviewListSchema), listReviews);
router.post("/", authenticate, authorize("customer"), validate(reviewCreateSchema), createReview);

export default router;
