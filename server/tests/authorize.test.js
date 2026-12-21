import { describe, expect, it } from "@jest/globals";
import { authorize } from "../src/middlewares/authorize.js";

const response = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};

describe("role authorization middleware", () => {
  it("returns 401 when authentication middleware has not set a user", () => {
    const req = {};
    const res = response();
    let nextCalled = false;
    authorize("admin")(req, res, () => { nextCalled = true; });
    expect(res.statusCode).toBe(401);
    expect(nextCalled).toBe(false);
  });

  it("returns 403 when the authenticated role is not allowed", () => {
    const req = { user: { role: "customer" } };
    const res = response();
    let nextCalled = false;
    authorize("admin")(req, res, () => { nextCalled = true; });
    expect(res.statusCode).toBe(403);
    expect(nextCalled).toBe(false);
  });

  it("continues for an explicitly allowed role", () => {
    const req = { user: { role: "admin" } };
    const res = response();
    let nextCalled = false;
    authorize("admin")(req, res, () => { nextCalled = true; });
    expect(nextCalled).toBe(true);
    expect(res.statusCode).toBe(200);
  });
});
