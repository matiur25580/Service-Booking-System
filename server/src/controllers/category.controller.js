import Category from "../models/Category.js";
import Service from "../models/Service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const listCategories = asyncHandler(async (req, res) => {
  const categories = await Category.find({ isActive: true })
    .select("name slug description")
    .sort({ name: 1 })
    .lean();

  return res.status(200).json({ success: true, data: { categories } });
});

export const createCategory = asyncHandler(async (req, res) => {
  const category = await Category.create(req.validated.body);
  return res.status(201).json({ success: true, message: "Category created.", data: { category } });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.validated.params.id);
  if (!category) return res.status(404).json({ success: false, message: "Category not found." });

  Object.assign(category, req.validated.body);
  await category.save();

  return res.status(200).json({ success: true, message: "Category updated.", data: { category } });
});

export const deactivateCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.validated.params.id);
  if (!category) return res.status(404).json({ success: false, message: "Category not found." });

  const dependentServices = await Service.countDocuments({
    category: category._id,
    status: { $in: ["active", "pending_review"] }
  });
  if (dependentServices > 0) {
    return res.status(409).json({
      success: false,
      message: "Move or deactivate active and pending services in this category before deactivating it."
    });
  }

  category.isActive = false;
  await category.save();
  return res.status(200).json({ success: true, message: "Category deactivated." });
});
