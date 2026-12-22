import { Router } from "express";
import {
  getMyProviderVerification,
  submitProviderVerification
} from "../controllers/provider-verification.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import { providerVerificationSubmitSchema } from "../validators/provider-verification.validators.js";

const router = Router();
router.use(authenticate, authorize("provider"));
router.get("/mine", getMyProviderVerification);
router.put("/", validate(providerVerificationSubmitSchema), submitProviderVerification);

export default router;
