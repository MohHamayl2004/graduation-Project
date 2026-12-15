import { ApiError } from "../errors/ApiError.js";

export function rasterType(bytes) {
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export function imageEnabled(env = process.env) {
  return Boolean(env.QWEN_IMAGE_API_KEY?.trim() && /^[a-z0-9-]{1,64}$/.test(env.QWEN_IMAGE_WORKSPACE || ""));
}

const unavailable = () => new ApiError(502, "IMAGE_FAILED", "تعذر إنشاء الصورة. يمكنك متابعة الشرح على السبورة.");

export function createTutorImage({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const usage = new Map();
  const cache = new Map();
  const pending = new Set();
  let day;
  return async function illustrate({ owner, id, scene }) {
    if (!imageEnabled(env)) throw new ApiError(503, "IMAGE_DISABLED", "خدمة الصور غير مفعّلة.");
    const today = Math.floor(Date.now() / 86400000);
    if (day !== today) { usage.clear(); day = today; }
    const key = owner + ":" + id;
    if (cache.has(key)) return cache.get(key);
    if (pending.has(owner) || (usage.get(owner) || 0) >= 3)
      throw new ApiError(429, "IMAGE_LIMIT", "انتظر اكتمال الصورة أو حاول غداً إذا بلغت الحد اليومي.");
    pending.add(owner);
    usage.set(owner, (usage.get(owner) || 0) + 1);
    try {
      const url = `https://${env.QWEN_IMAGE_WORKSPACE}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/images/generations`;
      const response = await fetchImpl(url, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(90000),
        headers: { Authorization: "Bearer " + env.QWEN_IMAGE_API_KEY.trim(), "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "qwen-image-3.0", size: "1024x1024", n: 1, response_format: "b64_json",
          prompt: "Create a clear, child-friendly textbook illustration. Express the concept visually with no lettering. " + scene,
          negative_prompt: "text, letters, numbers, labels, nudity, gore, watermarks",
        }),
      });
      if (!response.ok || !response.body) throw unavailable();
      let size = 0;
      const chunks = [];
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 12 * 1024 * 1024) throw unavailable();
        chunks.push(chunk);
      }
      const encoded = JSON.parse(Buffer.concat(chunks).toString()).data?.[0]?.b64_json;
      if (typeof encoded !== "string") throw unavailable();
      const bytes = Buffer.from(encoded, "base64");
      const mime = rasterType(bytes);
      if (!mime) throw unavailable();
      const result = { mime, bytes };
      if (cache.size >= 6) cache.delete(cache.keys().next().value);
      cache.set(key, result);
      return result;
    } catch {
      throw unavailable();
    } finally {
      pending.delete(owner);
    }
  };
}
