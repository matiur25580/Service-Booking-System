import { beforeAll, describe, expect, test } from "@jest/globals";

beforeAll(() => {
  process.env.JWT_ACCESS_SECRET = "test-secret-that-is-long-enough-for-unit-tests-123";
});

const { createAccessToken, createRefreshToken, hashRefreshToken, verifyAccessToken } =
  await import("../src/utils/tokens.js");

describe("authentication token utilities", () => {
  test("creates and verifies an access token with user identity and role", () => {
    const token = createAccessToken({ _id: "507f1f77bcf86cd799439011", role: "customer" });
    const payload = verifyAccessToken(token);

    expect(payload.sub).toBe("507f1f77bcf86cd799439011");
    expect(payload.role).toBe("customer");
  });

  test("binds access tokens to a refresh session family when supplied", () => {
    const token = createAccessToken(
      { _id: "507f1f77bcf86cd799439011", role: "customer", authVersion: 2 },
      "device-family-123"
    );
    const payload = verifyAccessToken(token);

    expect(payload.sessionFamilyId).toBe("device-family-123");
    expect(payload.authVersion).toBe(2);
  });

  test("creates opaque refresh tokens and stores only a one-way hash", () => {
    const first = createRefreshToken();
    const second = createRefreshToken();

    expect(first).not.toBe(second);
    expect(hashRefreshToken(first)).toHaveLength(64);
    expect(hashRefreshToken(first)).not.toBe(first);
    expect(hashRefreshToken(first)).toBe(hashRefreshToken(first));
  });
});
