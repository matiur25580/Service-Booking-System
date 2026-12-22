import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid notification ID.");

export const notificationListSchema = z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    unreadOnly: z.enum(["true", "false"]).default("false")
  })
});

export const notificationPreferencesUpdateSchema = z.object({
  body: z.object({
    realtimeBookingToasts: z.boolean()
  }),
  params: z.object({}),
  query: z.object({})
});

export const notificationIdSchema = z.object({
  body: z.object({}),
  params: z.object({ id: objectId }),
  query: z.object({})
});
