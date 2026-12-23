import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID.");
const isoDate = z.string().datetime({ offset: true });

export const availabilityCreateSchema = z.object({
  body: z.object({
    serviceId: objectId,
    startAt: isoDate,
    endAt: isoDate
  }).refine((value) => {
    const start = new Date(value.startAt).getTime();
    const end = new Date(value.endAt).getTime();
    return end > start && start > Date.now()
      && start % (15 * 60 * 1000) === 0
      && end % (15 * 60 * 1000) === 0
      && (end - start) % (15 * 60 * 1000) === 0
      && (end - start) <= 7 * 24 * 60 * 60 * 1000;
  }, "Availability must be a future, 15-minute-aligned window no longer than seven days."),
  params: z.object({}),
  query: z.object({})
});

export const availabilityListSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    serviceId: objectId,
    from: isoDate,
    to: isoDate
  }).refine((value) => new Date(value.to) > new Date(value.from), {
    message: "to must be later than from.",
    path: ["to"]
  })
});

export const availabilityIdSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const bookingCreateSchema = z.object({
  body: z.object({
    serviceId: objectId,
    startAt: isoDate
  }),
  params: z.object({}),
  query: z.object({})
});

export const bookingRescheduleCreateSchema = z.object({
  body: z.object({
    startAt: isoDate,
    reason: z.string().trim().max(500).optional()
  }),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const bookingRescheduleRespondSchema = z.object({
  body: z.object({
    decision: z.enum(["approve", "reject"]),
    note: z.string().trim().max(500).optional()
  }),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const bookingStatusSchema = z.object({
  body: z.object({
    status: z.enum(["confirmed", "on_the_way", "in_progress", "completed", "cancelled", "rejected"]),
    note: z.string().trim().max(500).optional()
  }),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const bookingListSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    status: z.enum(["pending", "confirmed", "on_the_way", "in_progress", "completed", "cancelled", "rejected"]).optional()
  })
});

export const bookingLocationSchema = z.object({
  body: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(10000).optional()
  }),
  params: z.object({ id: objectId }),
  query: z.object({})
});
