import { Router } from "express";
import {
  completeProviderDocumentUpload,
  createProviderDocumentUploadIntent,
  listMyProviderDocuments
} from "../controllers/provider-verification-documents.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import {
  providerDocumentIdSchema,
  providerDocumentUploadIntentSchema
} from "../validators/provider-verification-document.validators.js";

const router = Router();
router.use(authenticate, authorize("provider"));
router.get("/", listMyProviderDocuments);
router.post("/upload-intents", validate(providerDocumentUploadIntentSchema), createProviderDocumentUploadIntent);
router.post("/:id/complete", validate(providerDocumentIdSchema), completeProviderDocumentUpload);

export default router;
