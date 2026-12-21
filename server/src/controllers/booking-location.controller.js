import Booking from "../models/Booking.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { emitProviderLocation, emitProviderLocationCleared } from "../realtime/booking.events.js";

const TRACKABLE_STATUSES = ["on_the_way", "in_progress"];
const LOCATION_MAX_AGE_MS = 2 * 60 * 1000;

export const updateProviderLocation = asyncHandler(async (req, res) => {
  const { latitude, longitude, accuracy } = req.validated.body;
  const booking = await Booking.findOneAndUpdate(
    {
      _id: req.validated.params.id,
      provider: req.user._id,
      status: { $in: TRACKABLE_STATUSES }
    },
    { $set: { providerLocation: location } },
    { new: true, runValidators: true }
  ).populate("customer", "_id");

  if (!booking) {
    return res.status(404).json({
      success: false,
      message: "Active tracking booking not found or tracking is not available yet."
    });
  }

  const location = {
    latitude,
    longitude,
    ...(accuracy !== undefined ? { accuracy } : {}),
    updatedAt: new Date()
  };

  const publicLocation = {
    latitude: location.latitude,
    longitude: location.longitude,
    accuracy: location.accuracy ?? null,
    updatedAt: location.updatedAt
  };
  emitProviderLocation(req.app.get("io"), booking, publicLocation);

  return res.status(200).json({
    success: true,
    message: "Location shared with the customer.",
    data: { location: publicLocation }
  });
});

export const getBookingLocation = asyncHandler(async (req, res) => {
  const booking = await Booking.findOne({
    _id: req.validated.params.id,
    customer: req.user._id,
    status: { $in: TRACKABLE_STATUSES }
  }).select("providerLocation status");

  if (!booking || !booking.providerLocation?.updatedAt) {
    return res.status(404).json({
      success: false,
      message: "Provider location is not available for this booking."
    });
  }

  const updatedAt = new Date(booking.providerLocation.updatedAt);
  if (Date.now() - updatedAt.getTime() > LOCATION_MAX_AGE_MS) {
    return res.status(404).json({
      success: false,
      message: "Provider location is stale. Waiting for a fresh update."
    });
  }

  return res.status(200).json({
    success: true,
    data: {
      status: booking.status,
      location: {
        latitude: booking.providerLocation.latitude,
        longitude: booking.providerLocation.longitude,
        accuracy: booking.providerLocation.accuracy ?? null,
        updatedAt
      }
    }
  });
});

export const clearProviderLocation = asyncHandler(async (req, res) => {
  const booking = await Booking.findOneAndUpdate(
    { _id: req.validated.params.id, provider: req.user._id, status: { $in: TRACKABLE_STATUSES } },
    { $unset: { providerLocation: 1 } },
    { new: true }
  ).populate("customer", "_id");

  if (!booking) {
    return res.status(404).json({
      success: false,
      message: "Active tracking booking not found."
    });
  }

  emitProviderLocationCleared(req.app.get("io"), booking);
  return res.status(200).json({
    success: true,
    message: "Location sharing stopped and the saved location was cleared."
  });
});
