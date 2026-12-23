import mongoose from "mongoose";

const serviceSchema = new mongoose.Schema({
  provider: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
  title: { type: String, required: true, trim: true, minlength: 4, maxlength: 120 },
  description: { type: String, required: true, trim: true, minlength: 20, maxlength: 3000 },
  priceAmount: { type: Number, required: true, min: 0, max: 100000000 },
  currency: { type: String, required: true, uppercase: true, default: "INR", match: /^[A-Z]{3}$/ },
  durationMinutes: {
    type: Number,
    required: true,
    min: 15,
    max: 1440,
    validate: { validator: (value) => value % 15 === 0, message: "Duration must be a multiple of 15 minutes." }
  },
  images: [{ type: String, trim: true, maxlength: 2048 }],
  status: {
    type: String,
    enum: ["pending_review", "active", "rejected", "inactive"],
    default: "pending_review",
    index: true
  },
  rejectionReason: { type: String, trim: true, maxlength: 500, default: null }
}, { timestamps: true });

serviceSchema.index({ title: "text", description: "text" });
serviceSchema.index({ status: 1, category: 1, currency: 1, priceAmount: 1, createdAt: -1 });
serviceSchema.index({ provider: 1, status: 1, createdAt: -1 });

const Service = mongoose.model("Service", serviceSchema);
export default Service;
