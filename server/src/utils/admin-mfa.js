import crypto from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const OTP_PERIOD_SECONDS = 30;
const OTP_DIGITS = 6;

const encryptionKey = () => {
  const value = process.env.ADMIN_MFA_ENCRYPTION_KEY || "";
  if (!/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new Error("ADMIN_MFA_ENCRYPTION_KEY must be a 64-character hexadecimal key.");
  }
  return Buffer.from(value, "hex");
};

export const generateAdminMfaSecret = () => {
  const bytes = crypto.randomBytes(20);
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  let encoded = "";
  for (let index = 0; index < bits.length; index += 5) {
    encoded += BASE32_ALPHABET[parseInt(bits.slice(index, index + 5).padEnd(5, "0"), 2)];
  }
  return encoded;
};

const decodeBase32 = (value) => {
  const normalized = value.toUpperCase().replace(/=+$/g, "").replace(/\s/g, "");
  let bits = "";
  for (const character of normalized) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index < 0) throw new Error("Invalid authenticator secret.");
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
};

export const encryptAdminMfaSecret = (secret) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
};

export const decryptAdminMfaSecret = (encrypted) => {
  const [ivValue, tagValue, ciphertextValue] = String(encrypted || "").split(".");
  if (!ivValue || !tagValue || !ciphertextValue) throw new Error("Stored authenticator secret is invalid.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivValue, "base64url"));
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final()
  ]).toString("utf8");
};

export const getAdminTotpCode = (secret, timeMs = Date.now()) => {
  const counter = Math.floor(timeMs / 1000 / OTP_PERIOD_SECONDS);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac("sha1", decodeBase32(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % (10 ** OTP_DIGITS)).padStart(OTP_DIGITS, "0");
};

export const verifyAdminTotp = (secret, code, timeMs = Date.now()) => {
  if (!/^\d{6}$/.test(String(code || ""))) return null;
  const currentStep = Math.floor(timeMs / 1000 / OTP_PERIOD_SECONDS);
  for (const step of [currentStep - 1, currentStep, currentStep + 1]) {
    const expected = getAdminTotpCode(secret, step * OTP_PERIOD_SECONDS * 1000);
    const actualBuffer = Buffer.from(String(code));
    const expectedBuffer = Buffer.from(expected);
    if (actualBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return step;
  }
  return null;
};

export const createAdminMfaProvisioningUri = (secret, email) => {
  const issuer = "Service Booking Admin";
  const label = encodeURIComponent(`${issuer}:${email}`);
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(OTP_DIGITS),
    period: String(OTP_PERIOD_SECONDS)
  });
  return `otpauth://totp/${label}?${query.toString()}`;
};

export const hashAdminMfaChallenge = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

export const generateAdminMfaRecoveryCodes = (count = 10) =>
  Array.from({ length: count }, () => {
    const value = crypto.randomBytes(12).toString("hex").toUpperCase();
    return value.match(/.{1,4}/g).join("-");
  });

export const normalizeAdminMfaRecoveryCode = (code) =>
  String(code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();

export const hashAdminMfaRecoveryCode = (code) =>
  crypto.createHash("sha256").update(normalizeAdminMfaRecoveryCode(code)).digest("hex");
