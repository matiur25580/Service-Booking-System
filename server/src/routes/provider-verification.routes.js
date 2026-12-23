import { Router } from "express";
import {
  getMyProviderVerification,
  submitProviderVerification,
  uploadProviderVerificationDocument
} from "../controllers/provider-verification.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import { receiveProviderVerificationDocument, providerVerificationDocumentUploadLimiter } from "../middlewares/provider-verification-upload.js";
import { providerVerificationSubmitSchema } from "../validators/provider-verification.validators.js";

const router = Router();
router.use(authenticate, authorize("provider"));
router.get("/mine", getMyProviderVerification);
router.put("/", validate(providerVerificationSubmitSchema), submitProviderVerification);
router.post("/documents", providerVerificationDocumentUploadLimiter, receiveProviderVerificationDocument, uploadProviderVerificationDocument);

export default router;
