import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID.");
const credential = z.object({
  type: z.enum(["trade_license", "professional_license", "tax_registration", "insurance", "other"]),
  issuingAuthority: z.string().trim().min(2).max(120),
  referenceCode: z.string().trim().max(80).optional(),
  expiresAt: z.string().datetime({ offset: true }).optional()
});

export const providerVerificationSubmitSchema = z.object({
  body: z.object({
    legalName: z.string().trim().min(2).max(120),
    businessName: z.string().trim().min(2).max(120).optional(),
    businessType: z.enum(["individual", "sole_proprietorship", "partnership", "company"]),
    serviceRegion: z.string().trim().min(2).max(160),
    credentials: z.array(credential).min(1).max(10)
  }),
  params: z.object({}),
  query: z.object({})
});

export const providerVerificationIdSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const providerVerificationListSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    status: z.enum(["pending", "approved", "rejected", "expired"]).optional()
  })
});

export const providerVerificationReviewSchema = z.object({
  body: z.object({
    decision: z.enum(["approve", "reject"]),
    note: z.string().trim().min(5).max(1000).optional(),
    validUntil: z.string().datetime({ offset: true }).optional()
  }).refine((value) => value.decision !== "reject" || Boolean(value.note), {
    message: "A review note is required when rejecting a verification.",
    path: ["note"]
  }).refine((value) => value.decision !== "approve" || Boolean(value.validUntil), {
    message: "validUntil is required when approving a verification.",
    path: ["validUntil"]
  }).refine((value) => value.validUntil === undefined || new Date(value.validUntil) > new Date(), {
    message: "Verification validity must be in the future.",
    path: ["validUntil"]
  }),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const providerVerificationDocumentAccessSchema = z.object({ body: z.object({}), params: z.object({ id: objectId, documentId: objectId }), query: z.object({}) });
