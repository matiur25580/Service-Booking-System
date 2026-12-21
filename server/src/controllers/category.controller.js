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
  const category = await Category.findByIdAndUpdate(
    req.validated.params.id,
    { $set: req.validated.body },
    { new: true, runValidators: true }
  );

  if (!category) return res.status(404).json({ success: false, message: "Category not found." });
  return res.status(200).json({ success: true, message: "Category updated.", data: { category } });
});

export const deactivateCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.validated.params.id);
  if (!category) return res.status(404).json({ success: false, message: "Category not found." });

  const activeServices = await Service.countDocuments({ category: category._id, status: "active" });
  if (activeServices > 0) {
    return res.status(409).json({
      success: false,
      message: "Move or deactivate active services in this category before deactivating it."
    });
  }

  category.isActive = false;
  await category.save();
  return res.status(200).json({ success: true, message: "Category deactivated." });
});
