import { jest } from "@jest/globals";
import { requestContext } from "../src/middlewares/request-context.js";

const createResponse = () => ({
  headers: {},
  setHeader(name, value) { this.headers[name] = value; }
});

describe("requestContext", () => {
  test("generates and returns a request ID when none is supplied", () => {
    const req = { get: () => undefined };
    const res = createResponse();
    const next = jest.fn();

    requestContext(req, res, next);

    expect(req.id).toEqual(expect.any(String));
    expect(res.headers["x-request-id"]).toBe(req.id);
    expect(next).toHaveBeenCalledTimes(1);
  });

  test("preserves a safe caller-provided request ID", () => {
    const req = { get: () => "support-case_123.abc" };
    const res = createResponse();

    requestContext(req, res, jest.fn());

    expect(req.id).toBe("support-case_123.abc");
    expect(res.headers["x-request-id"]).toBe("support-case_123.abc");
  });

  test("replaces an unsafe caller-provided request ID", () => {
    const req = { get: () => "invalid id\\nforged-log-entry" };
    const res = createResponse();

    requestContext(req, res, jest.fn());

    expect(req.id).not.toBe("invalid id\\nforged-log-entry");
    expect(res.headers["x-request-id"]).toBe(req.id);
  });
});
