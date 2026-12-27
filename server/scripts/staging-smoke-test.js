import process from "node:process";

const apiOrigin = process.env.STAGING_API_URL?.replace(/\/+$/, "");
const clientOrigin = process.env.STAGING_CLIENT_URL?.replace(/\/+$/, "");

const fail = (message) => {
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
};

const pass = (message) => console.log(`PASS: ${message}`);

if (!apiOrigin || !clientOrigin) {
  console.error(
    "Usage: STAGING_API_URL=https://api.example.com STAGING_CLIENT_URL=https://app.example.com npm run test:staging --workspace=server"
  );
  process.exit(2);
}

for (const [label, value] of [["STAGING_API_URL", apiOrigin], ["STAGING_CLIENT_URL", clientOrigin]]) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      fail(`${label} must use HTTPS outside localhost.`);
    }
  } catch {
    fail(`${label} must be a valid absolute URL.`);
  }
}

if (process.exitCode) process.exit(process.exitCode);

// Check the actual frontend independently of the API's CORS configuration.
try {
  const response = await fetch(clientOrigin, {
    headers: { Accept: "text/html" },
    redirect: "error",
    signal: AbortSignal.timeout(30000)
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok) {
    fail(`Frontend returned HTTP ${response.status}.`);
  } else if (!/^text\/html(?:;|$)/i.test(contentType)) {
    fail("Frontend did not return an HTML document.");
  } else {
    pass("Frontend root responds successfully with HTML.");
  }
} catch (error) {
  fail(`Frontend request failed: ${error.message}`);
}

const healthUrl = `${apiOrigin}/api/v1/health`;
const timeout = AbortSignal.timeout(10000);

try {
  const response = await fetch(healthUrl, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: timeout
  });

  if (!response.ok) {
    fail(`Health endpoint returned HTTP ${response.status}.`);
  } else {
    const body = await response.json();
    if (body?.success !== true || body?.data?.status !== "ok") {
      fail("Health endpoint returned an unexpected response payload.");
    } else if (body?.data?.database !== "connected") {
      fail(`API is reachable but database status is "${body?.data?.database ?? "missing"}".`);
    } else {
      pass("Health endpoint responds and MongoDB reports connected.");
    }
  }
} catch (error) {
  fail(`Health request failed: ${error.message}`);
}

for (const [label, path] of [
  ["liveness", "/api/v1/health/live"],
  ["readiness", "/api/v1/health/ready"]
]) {
  try {
    const response = await fetch(`${apiOrigin}${path}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000)
    });
    const body = await response.json();
    if (!response.ok || body?.success !== true) {
      fail(`${label} probe failed with HTTP ${response.status}.`);
    } else if (label === "readiness" && body?.data?.status !== "ready") {
      fail("Readiness probe did not report ready.");
    } else {
      pass(`${label} probe passed.`);
    }
  } catch (error) {
    fail(`${label} probe failed: ${error.message}`);
  }
}

try {
  const response = await fetch(healthUrl, {
    method: "OPTIONS",
    headers: {
      Origin: clientOrigin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "content-type"
    },
    signal: AbortSignal.timeout(10000)
  });

  const allowedOrigin = response.headers.get("access-control-allow-origin");
  const credentials = response.headers.get("access-control-allow-credentials");

  if (allowedOrigin !== clientOrigin) {
    fail(`CORS allowed origin mismatch (received ${allowedOrigin ?? "no allow-origin header"}).`);
  } else if (credentials !== "true") {
    fail("CORS credentials header is missing or not true.");
  } else {
    pass("CORS allows the configured frontend origin with credentials.");
  }
} catch (error) {
  fail(`CORS preflight request failed: ${error.message}`);
}

try {
  const response = await fetch(healthUrl, {
    method: "OPTIONS",
    headers: {
      Origin: "https://unauthorized-origin.invalid",
      "Access-Control-Request-Method": "GET"
    },
    signal: AbortSignal.timeout(10000)
  });

  if (response.headers.has("access-control-allow-origin")) {
    fail("CORS unexpectedly allowed an untrusted origin.");
  } else {
    pass("CORS does not grant access to an untrusted origin.");
  }
} catch (error) {
  fail(`Untrusted-origin CORS check failed: ${error.message}`);
}

if (process.exitCode) {
  console.error("\nStaging smoke tests failed. Review the environment and deployment configuration.");
} else {
  console.log("\nAll staging smoke tests passed.");
}
