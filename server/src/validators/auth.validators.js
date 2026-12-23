import { z } from "zod";

const email = z.string().trim().email().max(254).transform((value) => value.toLowerCase());

export const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(80),
    email,
    password: z.string().min(8).max(72),
    role: z.enum(["customer", "provider"]).optional()
  }),
  params: z.object({}),
  query: z.object({})
});

export const loginSchema = z.object({
  body: z.object({
    email,
    password: z.string().min(1).max(72)
  }),
  params: z.object({}),
  query: z.object({})
});

export const adminMfaEnrollmentSchema = z.object({
  body: z.object({
    password: z.string().min(1).max(72)
  }),
  params: z.object({}),
  query: z.object({})
});

export const adminMfaConfirmationSchema = z.object({
  body: z.object({
    password: z.string().min(1).max(72),
    code: z.string().regex(/^\d{6}$/)
  }),
  params: z.object({}),
  query: z.object({})
});

export const adminMfaLoginSchema = z.object({
  body: z.object({
    challengeToken: z.string().min(20).max(4096),
    code: z.string().regex(/^\d{6}$/).optional(),
    recoveryCode: z.string().min(8).max(32).optional()
  }).refine((body) => Boolean(body.code) !== Boolean(body.recoveryCode), {
    message: "Provide exactly one authenticator code or recovery code."
  }),
  params: z.object({}),
  query: z.object({})
});

export const adminMfaSetupSchema = z.object({
  body: z.object({
    challengeToken: z.string().min(20).max(4096),
    password: z.string().min(1).max(72)
  }),
  params: z.object({}),
  query: z.object({})
});

export const adminMfaSetupConfirmationSchema = z.object({
  body: z.object({
    challengeToken: z.string().min(20).max(4096),
    password: z.string().min(1).max(72),
    code: z.string().regex(/^\\d{6}$/)
  }),
  params: z.object({}),
  query: z.object({})
});

export const adminMfaRecoveryRotationSchema = z.object({
  body: z.object({
    password: z.string().min(1).max(72),
    code: z.string().regex(/^\\d{6}$/)
  }),
  params: z.object({}),
  query: z.object({})
});
