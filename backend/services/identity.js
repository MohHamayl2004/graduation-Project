import { createHmac, randomInt } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import mongoose from "mongoose";
import { ApiError } from "../errors/ApiError.js";

const Challenge = mongoose.model(
  "SignupChallenge",
  new mongoose.Schema({
    _id: String,
    digest: String,
    issued: Date,
    attempts: Number,
    expiresAt: { type: Date, expires: 0 },
  }),
);
const digest = (email, code) =>
  createHmac("sha256", process.env.JWT_SECRET)
    .update(JSON.stringify([email, code]))
    .digest("hex");
const unavailable = () =>
  new ApiError(503, "EMAIL_UNAVAILABLE", "تعذّر إرسال رمز التحقق الآن. حاول مجددًا بعد قليل.");
const setupError = () =>
  new ApiError(503, "EMAIL_NOT_CONFIGURED", "خدمة التحقق بالبريد غير متاحة حاليًا. يرجى التواصل مع دعم نبراس.");

export function emailDelivery(email, env = process.env, send = fetch) {
  const key = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!key || !from) {
    console.warn("Signup email disabled. Missing", [!key && "RESEND_API_KEY", !from && "EMAIL_FROM"].filter(Boolean).join(", "));
    throw setupError();
  }
  return async (code) => {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [email],
        subject: "رمز تأكيد حساب نبراس",
        text: "رمزك صالح لعشر دقائق. لا تشاركه مع أي شخص.\n" + code,
      }),
    });
    if (response.ok) return;
    console.warn("Signup email rejected by Resend. HTTP", response.status);
    if ([401, 403].includes(response.status)) throw setupError();
    throw unavailable();
  };
}

export async function sendCode(email, deliver = emailDelivery(email)) {
  const code = String(randomInt(100000, 1000000));
  const hash = digest(email, code);
  try {
    await Challenge.updateOne(
      { _id: email, issued: { $lte: new Date(Date.now() - 60000) } },
      { $set: { digest: hash, issued: new Date(), attempts: 0, expiresAt: new Date(Date.now() + 600000) } },
      { upsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    throw new ApiError(429, "WAIT", "انتظر دقيقة بين طلبات الرمز");
  }
  try {
    await deliver(code);
  } catch (error) {
    await Challenge.deleteOne({ _id: email, digest: hash });
    if (error instanceof ApiError) throw error;
    throw unavailable();
  }
}
export async function consumeCode(email, code) {
  const valid = { _id: email, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } };
  const hash = digest(email, code);
  if (typeof code === "string" && (await Challenge.findOneAndDelete({ ...valid, digest: hash }))) return;
  await Challenge.updateOne({ ...valid, digest: { $ne: hash } }, { $inc: { attempts: 1 } });
  throw new ApiError(400, "INVALID_CODE", "الرمز خاطئ أو انتهت صلاحيته. اطلب رمزًا جديدًا بعد خمس محاولات.");
}

const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
export async function googleIdentity(credential) {
  if (!process.env.GOOGLE_CLIENT_ID) throw new ApiError(503, "GOOGLE_DISABLED", "دخول Google غير مُعدّ");
  const { payload } = await jwtVerify(credential, keys, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    algorithms: ["RS256"],
    audience: process.env.GOOGLE_CLIENT_ID,
    requiredClaims: ["sub", "exp", "email"],
  }).catch(() => ({}));
  if (
    !payload?.sub ||
    payload.email_verified !== true ||
    (!payload.hd && !payload.email.endsWith("@gmail.com"))
  )
    throw new ApiError(401, "GOOGLE_INVALID", "تعذر إثبات ملكية البريد عبر Google. استخدم التسجيل بالبريد.");
  return payload;
}
