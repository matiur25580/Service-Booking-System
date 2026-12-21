import { z } from "zod";

const objectId = z.string().regex(/^[a-f\\d]{24}$/i, "Invalid ID.");

export const reviewCreateSchema = z.object({
  body: z.object({
    bookingId: objectId,
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(1000).optional().default("")
  }),
  params: z.object({}),
  query: z.object({})
});

export const reviewListSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    serviceId: objectId.optional(),
    providerId: objectId.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10)
  }).refine((value) => Boolean(value.serviceId || value.providerId), "serviceId or providerId is required.")
});
