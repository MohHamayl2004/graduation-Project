import mongoose from "mongoose";
import { createHash } from "node:crypto";
const id = mongoose.Schema.Types.ObjectId;
export const Device = mongoose.model(
  "DeviceSession",
  new mongoose.Schema({
    owner: { type: id, index: true },
    digest: { type: String, unique: true, select: false },
    version: Number,
    device: String,
    signedAt: Date,
    expiresAt: { type: Date, expires: 0 },
    revoked: Boolean,
  }),
);
export async function deviceFor(token, claims, agent = "") {
  const digest = createHash("sha256").update(token).digest("hex");
  const device =
    [
      agent.match(/Edg|Firefox|Chrome|Safari/)?.[0],
      agent.match(/Windows|Android|iPhone|iPad|Macintosh|Linux/)?.[0],
    ]
      .filter(Boolean)
      .join(" · ") || "—";
  const filter = { digest };
  const existing = await Device.findOne(filter).lean();
  if (existing) return existing;
  const data = {
    owner: claims.sub,
    device,
    version: claims.version || 0,
    signedAt: new Date(claims.iat * 1000),
    expiresAt: new Date(claims.exp * 1000),
  };
  try {
    return await Device.findOneAndUpdate(
      filter,
      { $setOnInsert: data },
      { returnDocument: "after", upsert: true },
    ).lean();
  } catch (e) {
    if (e.code !== 11000) throw e;
    return Device.findOne(filter).lean();
  }
}
