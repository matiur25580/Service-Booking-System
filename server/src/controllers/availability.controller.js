import mongoose from "mongoose";
import AvailabilitySlot from "../models/AvailabilitySlot.js";
import Service from "../models/Service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const SLOT_MS = 15 * 60 * 1000;

export const createAvailability = asyncHandler(async (req, res) => {
  const { serviceId, startAt, endAt } = req.validated.body;
  const service = await Service.findOne({
    _id: serviceId,
    provider: req.user._id,
    status: "active"
  }).select("_id durationMinutes");

  if (!service) {
    return res.status(404).json({ success: false, message: "Active service not found for this provider." });
  }

  const start = new Date(startAt);
  const end = new Date(endAt);
  const slots = [];
  for (let cursor = start.getTime(); cursor < end.getTime(); cursor += SLOT_MS) {
    slots.push({
      provider: req.user._id,
      service: service._id,
      startAt: new Date(cursor),
      endAt: new Date(cursor + SLOT_MS),
      status: "available"
    });
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await AvailabilitySlot.insertMany(slots, { ordered: true, session });
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This availability overlaps an existing slot. No new slots were saved."
      });
    }
    throw error;
  } finally {
    await session.endSession();
  }

  return res.status(201).json({
    success: true,
    message: "Availability slots created.",
    data: { createdCount: slots.length, slotMinutes: 15 }
  });
});

export const listPublicAvailability = asyncHandler(async (req, res) => {
  const { serviceId, from, to } = req.validated.query;
  const serviceIsActive = await Service.exists({ _id: serviceId, status: "active" });
  if (!serviceIsActive) {
    return res.status(404).json({ success: false, message: "Active service not found." });
  }

  const slots = await AvailabilitySlot.find({
    service: serviceId,
    status: "available",
    startAt: { $gte: new Date(from), $lt: new Date(to) }
  })
    .select("provider service startAt endAt")
    .sort({ startAt: 1 })
    .lean();

  return res.status(200).json({ success: true, data: { slots } });
});

export const listMyAvailability = asyncHandler(async (req, res) => {
  const slots = await AvailabilitySlot.find({
    provider: req.user._id,
    startAt: { $gte: new Date() }
  })
    .populate({ path: "service", select: "title durationMinutes currency priceAmount" })
    .sort({ startAt: 1 })
    .limit(500)
    .lean();

  return res.status(200).json({ success: true, data: { slots } });
});

export const deleteAvailability = asyncHandler(async (req, res) => {
  const slot = await AvailabilitySlot.findOneAndDelete({
    _id: req.validated.params.id,
    provider: req.user._id,
    status: "available",
    startAt: { $gt: new Date() }
  });

  if (!slot) {
    return res.status(404).json({
      success: false,
      message: "Available future slot not found. Booked slots cannot be deleted."
    });
  }

  return res.status(200).json({ success: true, message: "Availability slot removed." });
});
