import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID.");
const currencyCode = z.string().trim().regex(/^[A-Za-z]{3}$/).transform((value) => value.toUpperCase());
const durationMinutes = z.number().int().min(15).max(1440).multipleOf(15);
const serviceFields = {
  title: z.string().trim().min(4).max(120),
  description: z.string().trim().min(20).max(3000),
  categoryId: objectId,
  priceAmount: z.number().finite().min(0).max(100000000),
  currency: currencyCode.optional().default("INR"),
  durationMinutes,
  images: z.array(z.string().url().max(2048)).max(8).optional().default([])
};

export const serviceCreateSchema = z.object({
  body: z.object(serviceFields),
  params: z.object({}),
  query: z.object({})
});

export const serviceUpdateSchema = z.object({
  body: z.object({
    title: serviceFields.title.optional(),
    description: serviceFields.description.optional(),
    categoryId: serviceFields.categoryId.optional(),
    priceAmount: serviceFields.priceAmount.optional(),
    currency: currencyCode.optional(),
    durationMinutes: durationMinutes.optional(),
    images: z.array(z.string().url().max(2048)).max(8).optional()
  }).refine((value) => Object.keys(value).length > 0, "Provide at least one field to update."),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const serviceIdSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const serviceListSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
    q: z.string().trim().min(1).max(100).optional(),
    category: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100).optional(),
    providerId: objectId.optional(),
    currency: currencyCode.optional(),
    minPrice: z.coerce.number().finite().min(0).optional(),
    maxPrice: z.coerce.number().finite().min(0).optional()
  }).refine((query) => query.minPrice === undefined || query.maxPrice === undefined || query.minPrice <= query.maxPrice, {
    message: "minPrice must be less than or equal to maxPrice.",
    path: ["maxPrice"]
  }).refine((query) => {
    const hasPriceFilter = query.minPrice !== undefined || query.maxPrice !== undefined;
    const sortsByPrice = query.sort === "price_asc" || query.sort === "price_desc";
    return (!hasPriceFilter && !sortsByPrice) || Boolean(query.currency);
  }, {
    message: "currency is required when filtering or sorting by price.",
    path: ["currency"]
  })
});

export const serviceModerationSchema = z.object({
  body: z.object({
    status: z.enum(["active", "rejected"]),
    rejectionReason: z.string().trim().min(5).max(500).optional()
  }).refine((value) => value.status !== "rejected" || Boolean(value.rejectionReason), {
    message: "A rejection reason is required when rejecting a service.",
    path: ["rejectionReason"]
  }),
  params: z.object({ id: objectId }),
  query: z.object({})
});
