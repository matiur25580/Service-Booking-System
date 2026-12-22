const API_BASE = "https://api.razorpay.com/v1";

const credentials = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    const error = new Error("Razorpay test credentials are not configured.");
    error.statusCode = 503;
    throw error;
  }
  return { keyId, authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}` };
};

export const getRazorpayKeyId = () => credentials().keyId;

export const razorpayRequest = async (path, { method = "GET", body, headers = {} } = {}) => {
  const { authorization } = credentials();
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: authorization,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000)
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.error?.description || payload?.error?.reason || "Razorpay request failed.");
    error.statusCode = response.status >= 500 ? 502 : 400;
    error.gatewayCode = payload?.error?.code;
    throw error;
  }
  return payload;
};
