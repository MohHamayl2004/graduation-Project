import mongoose from "mongoose";
import { defaults } from "../../shared/preferences.js";
import { Preferences } from "../voice/routes.js";
const voiceKeys = ["voice", "language", "volume", "sound", "hidden"];
export async function readPrefs(owner) {
  const record = await Preferences.findOne({ owner }).lean();
  return {
    ...defaults,
    ...record?.options,
    ...Object.fromEntries(voiceKeys.filter((k) => record?.[k] != null).map((k) => [k, record[k]])),
  };
}
export async function patchPrefs(owner, patch) {
  const set = Object.fromEntries(
    Object.entries(patch).map(([k, v]) => [voiceKeys.includes(k) ? k : "options." + k, v]),
  );
  await Preferences.updateOne({ owner }, { $set: set }, { upsert: true });
}
export const Rating = mongoose.model(
  "StudentRating",
  new mongoose.Schema(
    { owner: { type: mongoose.Schema.Types.ObjectId, unique: true }, stars: Number, comment: String },
    { timestamps: true },
  ),
);
