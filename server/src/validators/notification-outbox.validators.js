import { z } from "zod";

const objectId = z.string().regex(/^[a-f\\d]{24}$/i, "Invalid ID.");

export const notificationOutboxListSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20)
  })
});

export const notificationOutboxIdSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectId }),
  query: z.object({})
});
