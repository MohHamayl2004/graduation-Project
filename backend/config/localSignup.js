import { createHmac } from "node:crypto";

export const localSignupEnabled = () =>
  process.env.NODE_ENV === "development" && process.env.NIPRAS_LOCAL_SIGNUP === "true";

const loopback = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const hosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function localSignup(req) {
  if (!localSignupEnabled() || !loopback.has(req.socket.remoteAddress) || !hosts.has(req.hostname)) return false;
  const origin = req.get("origin");
  if (!origin) return true;
  try {
    return hosts.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

// Development and production may share MongoDB. Keep real email addresses
// available for later verified signups and isolate local accounts by server.
export function localAddress(email) {
  const id = createHmac("sha256", process.env.JWT_SECRET).update("local-signup:" + email).digest("hex");
  return id + "@local.nipras.invalid";
}
