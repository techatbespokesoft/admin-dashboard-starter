// Request hardening shared by the routes: security headers, a size-limited body reader and a
// guard against prototype keys in user input.

/** Largest request body the server reads, in bytes. */
export const BODY_LIMIT = 1024 * 1024;

/**
 * Sent with every response. The pages load only same-origin scripts and styles and have no inline
 * script, style element or style attribute, so the policy needs no 'unsafe-inline'.
 */
export const SECURITY_HEADERS = {
  "content-security-policy": [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "x-frame-options": "DENY",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "cross-origin-opener-policy": "same-origin",
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** True for keys that reach Object.prototype when used as a property name. */
export const isUnsafeKey = (key) => UNSAFE_KEYS.has(String(key));

/** Throws 400 when a value taken from user input is used as an object key or lookup. */
export function safeKey(value, name = "key") {
  if (isUnsafeKey(value)) throw new HttpError(400, `${name} is not allowed`);
  return value;
}

/** Throws 400 when any key, at any depth, is a prototype key. */
export function assertSafeKeys(value) {
  if (!value || typeof value !== "object") return value;
  for (const key of Object.keys(value)) {
    safeKey(key);
    assertSafeKeys(value[key]);
  }
  return value;
}

/**
 * Reads a JSON or form body into a plain object. 413 past `limit` bytes, 400 on malformed JSON,
 * a body that is not an object, or a prototype key.
 */
export async function readBody(req, limit = BODY_LIMIT) {
  const declared = Number(req.headers["content-length"]);
  if (declared > limit) throw new HttpError(413, "body too large");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "body too large");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!/json/.test(req.headers["content-type"] || "")) return assertSafeKeys(Object.fromEntries(new URLSearchParams(text)));
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "JSON body must be an object");
  return assertSafeKeys(body);
}
