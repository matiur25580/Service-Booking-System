import { describe, expect, test } from "@jest/globals";
import { loginSchema, registerSchema } from "../src/validators/auth.validators.js";

const emptyContext = { params: {}, query: {} };

describe("authentication request validation", () => {
  test("accepts a customer registration payload", () => {
    const result = registerSchema.safeParse({
      ...emptyContext,
      body: {
        name: "Alex Morgan",
        email: "ALEX@example.com",
        password: "strong-password",
        role: "customer"
      }
    });

    expect(result.success).toBe(true);
    expect(result.data.body.email).toBe("alex@example.com");
  });

  test("rejects public admin registration", () => {
    const result = registerSchema.safeParse({
      ...emptyContext,
      body: {
        name: "Platform Admin",
        email: "admin@example.com",
        password: "strong-password",
        role: "admin"
      }
    });

    expect(result.success).toBe(false);
  });

  test("rejects passwords shorter than eight characters", () => {
    const result = registerSchema.safeParse({
      ...emptyContext,
      body: {
        name: "Alex Morgan",
        email: "alex@example.com",
        password: "short"
      }
    });

    expect(result.success).toBe(false);
  });

  test("accepts valid login credentials", () => {
    const result = loginSchema.safeParse({
      ...emptyContext,
      body: { email: "alex@example.com", password: "password123" }
    });

    expect(result.success).toBe(true);
  });
});
