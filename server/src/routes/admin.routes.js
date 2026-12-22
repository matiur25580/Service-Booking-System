import { Router } from "express";
import { getAdminDashboard, listAdminUsers, listAdminAuditLogs } from "../controllers/admin.controller.js";
import {
  listProviderVerifications,
  reviewProviderVerification
} from "../controllers/provider-verification.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import {
  providerVerificationListSchema,
  providerVerificationReviewSchema
} from "../validators/provider-verification.validators.js";
import { z } from "zod";

const router = Router();
const userListSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    role: z.enum(["customer", "provider", "admin"]).optional()
  })
});

router.use(authenticate, authorize("admin"));
router.get("/dashboard", getAdminDashboard);
router.get("/users", validate(userListSchema), listAdminUsers);
router.get("/audit-logs", validate(userListSchema), listAdminAuditLogs);
router.get("/provider-verifications", validate(providerVerificationListSchema), listProviderVerifications);
router.patch("/provider-verifications/:id/review", validate(providerVerificationReviewSchema), reviewProviderVerification);

export default router;
