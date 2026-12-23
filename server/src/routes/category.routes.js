import { Router } from "express";
import {
  listCategories,
  createCategory,
  updateCategory,
  deactivateCategory
} from "../controllers/category.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { validate } from "../middlewares/validate.js";
import {
  categoryCreateSchema,
  categoryUpdateSchema,
  categoryIdSchema
} from "../validators/category.validators.js";

const router = Router();

router.get("/", listCategories);
router.post("/", authenticate, authorize("admin"), validate(categoryCreateSchema), createCategory);
router.patch("/:id", authenticate, authorize("admin"), validate(categoryUpdateSchema), updateCategory);
router.delete("/:id", authenticate, authorize("admin"), validate(categoryIdSchema), deactivateCategory);

export default router;
