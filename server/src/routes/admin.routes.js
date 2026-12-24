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
import { validate } from "../middlewares/validate.js";
import {
  providerVerificationListSchema,
  providerVerificationReviewSchema,
  providerVerificationDocumentAccessSchema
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
router.get("/notification-queue", getNotificationQueueHealth);
router.get("/notification-outbox/dead-letters", validate(notificationOutboxListSchema), listNotificationDeadLetters);
router.post("/notification-outbox/dead-letters/:id/replay", validate(notificationOutboxIdSchema), replayNotificationDeadLetter);
router.get("/provider-verifications", validate(providerVerificationListSchema), listProviderVerifications);
router.patch("/provider-verifications/:id/review", validate(providerVerificationReviewSchema), reviewProviderVerification);
router.get("/provider-verifications/:id/documents/:documentId/access", validate(providerVerificationDocumentAccessSchema), getProviderVerificationDocumentAccess);

export default router;
