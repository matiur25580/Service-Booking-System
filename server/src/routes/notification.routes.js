import { Router } from "express";
import {
  getUnreadNotificationCount,
  listMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead
} from "../controllers/notification.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { validate } from "../middlewares/validate.js";
import { notificationIdSchema, notificationListSchema } from "../validators/notification.validators.js";

const router = Router();
router.use(authenticate);
router.get("/", validate(notificationListSchema), listMyNotifications);
router.get("/unread-count", getUnreadNotificationCount);
router.patch("/read-all", markAllNotificationsAsRead);
router.patch("/:id/read", validate(notificationIdSchema), markNotificationAsRead);

export default router;
