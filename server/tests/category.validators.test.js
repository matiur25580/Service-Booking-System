import { describe, expect, it } from "@jest/globals";
import {
  categoryCreateSchema,
  categoryUpdateSchema
} from "../src/validators/category.validators.js";

describe("category validators", () => {
  it("accepts a valid category", () => {
    const result = categoryCreateSchema.safeParse({
      body: { name: "Home Plumbing", description: "Repairs and installations." },
      params: {},
      query: {}
    });
    expect(result.success).toBe(true);
  });

  it("rejects an empty category update", () => {
    const result = categoryUpdateSchema.safeParse({
      body: {},
      params: { id: "507f1f77bcf86cd799439011" },
      query: {}
    });
    expect(result.success).toBe(false);
  });
});
