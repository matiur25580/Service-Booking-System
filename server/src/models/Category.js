import mongoose from "mongoose";

const slugify = (value) => value
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

const categorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80, unique: true },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  description: { type: String, trim: true, maxlength: 500, default: "" },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

categorySchema.pre("validate", function () {
  if (this.isModified("name") || !this.slug) this.slug = slugify(this.name);
});

categorySchema.index({ isActive: 1, name: 1 });

const Category = mongoose.model("Category", categorySchema);
export default Category;
