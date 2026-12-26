import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/staging-smoke-test.js", import.meta.url));

function runSmoke(env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
      env: { ...process.env, STAGING_API_URL: "", STAGING_CLIENT_URL: "", ...env },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
  });
}

describe("staging smoke CLI contract (local mock only)", () => {
  let server;
  let origin;
  let ready;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === "/" && req.method === "GET") {
        res.writeHead(200, { "content-type": "text/html" });
        res.end("<!doctype html><title>Mock</title>");
        return;
      }
      if (req.method === "OPTIONS") {
        const trusted = req.headers.origin === origin;
        if (trusted) {
          res.setHeader("access-control-allow-origin", origin);
          res.setHeader("access-control-allow-credentials", "true");
        }
        res.writeHead(204).end();
        return;
      }
      const payloads = {
        "/api/v1/health": { success: true, data: { status: "ok", database: "connected" } },
        "/api/v1/health/live": { success: true, data: { status: "alive" } },
        "/api/v1/health/ready": ready
          ? { success: true, data: { status: "ready" } }
          : { success: false, data: { status: "not_ready" } }
      };
      if (!Object.hasOwn(payloads, req.url)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(req.url.endsWith("/ready") && !ready ? 503 : 200, {
        "content-type": "application/json"
      });
      res.end(JSON.stringify(payloads[req.url]));
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    origin = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(() => { ready = true; });

  afterAll(async () => {
    if (server?.listening) await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  });

  test("missing configuration exits with usage status 2", async () => {
    const result = await runSmoke();
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Usage:");
  });

  test("rejects insecure non-local origins before making requests", async () => {
    const result = await runSmoke({
      STAGING_API_URL: "http://example.invalid",
      STAGING_CLIENT_URL: "http://example.invalid"
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("must use HTTPS outside localhost");
  });

  test("passes healthy API and exact trusted/untrusted CORS contract", async () => {
    const result = await runSmoke({ STAGING_API_URL: origin, STAGING_CLIENT_URL: origin });
    expect(result).toEqual(expect.objectContaining({ code: 0, stderr: "" }));
    expect(result.stdout).toContain("Readiness probe passed");
    expect(result.stdout).toContain("CORS allows the configured frontend origin");
    expect(result.stdout).toContain("CORS does not grant access to an untrusted origin");
  });

  test("returns failure when readiness reports HTTP 503", async () => {
    ready = false;
    const result = await runSmoke({ STAGING_API_URL: origin, STAGING_CLIENT_URL: origin });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("readiness probe failed with HTTP 503");
    expect(result.stdout).not.toContain("All staging smoke tests passed");
  });
});
