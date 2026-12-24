import { Router } from "express";
import { getAdminDashboard, listAdminUsers, listAdminAuditLogs } from "../controllers/admin.controller.js";
import { getNotificationQueueHealth, listNotificationDeadLetters, replayNotificationDeadLetter } from "../controllers/notification-outbox.controller.js";
import { notificationOutboxIdSchema, notificationOutboxListSchema } from "../validators/notification-outbox.validators.js";
import {
  listProviderVerifications,
  reviewProviderVerification,
  getProviderVerificationDocumentAccess
} from "../controllers/provider-verification.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requireTrustedOrigin } from "../middlewares/requireTrustedOrigin.js";
import { adminMfaRateLimiter } from "../middlewares/auth-rate-limit.js";
import { validate } from "../middlewares/validate.js";
import {
  providerVerificationListSchema,
  providerVerificationReviewSchema,
  providerVerificationDocumentAccessSchema
} from "../validators/provider-verification.validators.js";
import { z } from "zod";
import {
  createAdminMfaRecoveryRequest,
  listAdminMfaRecoveryRequests,
  approveAdminMfaRecoveryRequest,
  rejectAdminMfaRecoveryRequest
} from "../controllers/admin-mfa-recovery.controller.js";
import { authorizeAdminMfaRecoveryOperator } from "../middlewares/authorizeAdminMfaRecoveryOperator.js";
import {
  adminMfaRecoveryCreateSchema,
  adminMfaRecoveryListSchema,
  adminMfaRecoveryIdSchema,
  adminMfaRecoveryRejectSchema
} from "../validators/admin-mfa-recovery.validators.js";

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

// Trusted-operator MFA recovery is isolated behind an explicit, separately provisioned grant.
router.use("/security/mfa-recovery-requests", adminMfaRateLimiter, authorizeAdminMfaRecoveryOperator);
router.post("/security/mfa-recovery-requests", requireTrustedOrigin, validate(adminMfaRecoveryCreateSchema), createAdminMfaRecoveryRequest);
router.get("/security/mfa-recovery-requests", validate(adminMfaRecoveryListSchema), listAdminMfaRecoveryRequests);
router.post("/security/mfa-recovery-requests/:id/approve", requireTrustedOrigin, validate(adminMfaRecoveryIdSchema), approveAdminMfaRecoveryRequest);
router.post("/security/mfa-recovery-requests/:id/reject", requireTrustedOrigin, validate(adminMfaRecoveryRejectSchema), rejectAdminMfaRecoveryRequest);

router.get("/dashboard", getAdminDashboard);
router.get("/users", validate(userListSchema), listAdminUsers);
router.get("/audit-logs", validate(userListSchema), listAdminAuditLogs);
router.get("/notification-queue", getNotificationQueueHealth);
router.get("/notification-outbox/dead-letters", validate(notificationOutboxListSchema), listNotificationDeadLetters);
router.post("/notification-outbox/dead-letters/:id/replay", validate(notificationOutboxIdSchema), replayNotificationDeadLetter);
router.get("/provider-verifications", validate(providerVerificationListSchema), listProviderVerifications);
router.patch("/provider-verifications/:id/review", validate(providerVerificationReviewSchema), reviewProviderVerification);
router.get("/provider-verifications/:id/documents/:documentId/access", validate(providerVerificationDocumentAccessSchema), getProviderVerificationDocumentAccess);

export default router;
