import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid category ID.");

export const categoryCreateSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(500).optional().default("")
  }),
  params: z.object({}),
  query: z.object({})
});

export const categoryUpdateSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(500).optional()
  }).refine((value) => Object.keys(value).length > 0, "Provide at least one field to update."),
  params: z.object({ id: objectId }),
  query: z.object({})
});

export const categoryIdSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectId }),
  query: z.object({})
});
