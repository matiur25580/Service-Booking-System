import { Router } from "express";
import {
  listServices,
  getServiceById,
  listMyServices,
  createService,
  updateMyService,
  deleteMyService,
  moderateService
} from "../controllers/service.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import {
  serviceCreateSchema,
  serviceUpdateSchema,
  serviceIdSchema,
  serviceListSchema,
  serviceModerationSchema
} from "../validators/service.validators.js";

const router = Router();

router.get("/", validate(serviceListSchema), listServices);
router.get("/mine", authenticate, authorize("provider"), listMyServices);
router.post("/", authenticate, authorize("provider"), validate(serviceCreateSchema), createService);
router.patch("/:id", authenticate, authorize("provider"), validate(serviceUpdateSchema), updateMyService);
router.delete("/:id", authenticate, authorize("provider"), validate(serviceIdSchema), deleteMyService);
router.patch("/:id/moderation", authenticate, authorize("admin"), validate(serviceModerationSchema), moderateService);
router.get("/:id", validate(serviceIdSchema), getServiceById);

export default router;
