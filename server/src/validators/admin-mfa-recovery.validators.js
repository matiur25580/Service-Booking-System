import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "A valid administrator ID is required.");
const password = z.string().min(1).max(72);
const code = z.string().regex(/^\d{6}$/);

export const adminMfaRecoveryCreateSchema = z.object({
  body: z.object({
    targetAdminId: objectId,
    password,
    code,
    incidentReference: z.string().trim().min(3).max(100).regex(/^[a-zA-Z0-9._:/-]+$/),
    verificationMethod: z.enum(["pre_registered_phone", "video_with_known_contact", "in_person"]),
    identityVerified: z.literal(true)
  }),
  params: z.object({}),
  query: z.object({})
});

export const adminMfaRecoveryListSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20)
  })
});

export const adminMfaRecoveryIdSchema = z.object({
  body: z.object({
    password,
    code,
    identityVerified: z.literal(true)
  }),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const adminMfaRecoveryRejectSchema = z.object({
  body: z.object({
    password,
    code,
    reasonCode: z.enum(["identity_verification_failed", "evidence_insufficient", "policy_violation", "other"])
  }),
  params: z.object({ id: objectId }),
  query: z.object({})
});
