import { Router } from "express";
import {
  getNotificationPreferences,
  getUnreadNotificationCount,
  listMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  updateNotificationPreferences
} from "../controllers/notification.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { validate } from "../middlewares/validate.js";
import {
  notificationIdSchema,
  notificationListSchema,
  notificationPreferencesUpdateSchema
} from "../validators/notification.validators.js";

const router = Router();
router.use(authenticate);
router.get("/preferences", getNotificationPreferences);
router.patch("/preferences", validate(notificationPreferencesUpdateSchema), updateNotificationPreferences);
router.get("/", validate(notificationListSchema), listMyNotifications);
router.get("/unread-count", getUnreadNotificationCount);
router.patch("/read-all", markAllNotificationsAsRead);
router.patch("/:id/read", validate(notificationIdSchema), markNotificationAsRead);

export default router;
