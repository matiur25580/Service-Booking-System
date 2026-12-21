import Booking from "../models/Booking.js";
import Review from "../models/Review.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const createReview = asyncHandler(async (req, res) => {
  const { bookingId, rating, comment } = req.validated.body;
  const booking = await Booking.findOne({
    _id: bookingId,
    customer: req.user._id,
    status: "completed"
  }).select("_id customer provider service");

  if (!booking) {
    return res.status(404).json({ success: false, message: "A completed booking owned by you was not found." });
  }

  const existing = await Review.findOne({ booking: booking._id }).select("_id");
  if (existing) return res.status(409).json({ success: false, message: "This booking has already been reviewed." });

  try {
    const review = await Review.create({
      booking: booking._id,
      customer: booking.customer,
      provider: booking.provider,
      service: booking.service,
      rating,
      comment
    });
    await review.populate([{ path: "customer", select: "name" }, { path: "service", select: "title" }]);
    return res.status(201).json({ success: true, message: "Thank you for reviewing this service.", data: { review } });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "This booking has already been reviewed." });
    }
    throw error;
  }
});

export const listReviews = asyncHandler(async (req, res) => {
  const { serviceId, providerId, page, limit } = req.validated.query;
  const filter = serviceId ? { service: serviceId } : { provider: providerId };
  const [reviews, total, summary] = await Promise.all([
    Review.find(filter)
      .populate({ path: "customer", select: "name" })
      .populate({ path: "service", select: "title" })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter),
    Review.aggregate([
      { $match: serviceId ? { service: (await import("mongoose")).default.Types.ObjectId.createFromHexString(serviceId) } : { provider: (await import("mongoose")).default.Types.ObjectId.createFromHexString(providerId) } },
      { $group: { _id: null, averageRating: { $avg: "$rating" }, totalReviews: { $sum: 1 } } }
    ])
  ]);

  return res.status(200).json({
    success: true,
    data: {
      reviews,
      summary: summary[0] || { averageRating: 0, totalReviews: 0 },
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    }
  });
});
