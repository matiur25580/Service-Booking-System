import { z } from "zod";

const objectId = z.string().regex(/^[a-f\\d]{24}$/i, "Invalid ID.");
const idempotencyKey = z.string().uuid();
const documentType = z.enum([
  "trade_license", "professional_license", "tax_registration", "insurance", "other"
]);
const filename = z.string().trim().min(1).max(160)
  .refine((value) => !/[\\/\\\\\\r\\n\\0]/.test(value), "Filename must not contain path characters.");

export const providerDocumentUploadIntentSchema = z.object({
  body: z.object({
    credentialType: documentType,
    filename,
    contentType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
    fileSize: z.number().int().positive().max(10 * 1024 * 1024),
    idempotencyKey
  }),
  params: z.object({}),
  query: z.object({})
});

export const providerDocumentIdSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectId }),
  query: z.object({})
});
