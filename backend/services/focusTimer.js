import mongoose from "mongoose";
import { subjectsFor } from "../../shared/learningMap.js";
import { ApiError } from "../errors/ApiError.js";

// One document per student. The built-in unique _id index serializes first
// starts even on deployments where automatic secondary indexes are off.
const schema = new mongoose.Schema(
  {
    _id: mongoose.Schema.Types.ObjectId,
    owner: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    revision: Number,
    settings: {
      focus: Number,
      short: Number,
      long: Number,
      subjectId: String,
      auto: Boolean,
      sound: Boolean,
    },
    phase: String,
    status: String,
    endsAt: Number,
    remainingMs: Number,
    startedAt: Number,
    completed: Number,
    focusMs: Number,
    recent: [Object],
  },
  { versionKey: false },
);
export const FocusTimer = mongoose.model("FocusTimer", schema);

const minute = 60000;
const duration = (timer) => timer.settings[timer.phase] * minute;
const invalid = () => new ApiError(400, "INVALID_TIMER", "تحقق من المادة وإعدادات المؤقّت.");
const conflict = () => new ApiError(409, "TIMER_CHANGED", "تغيّرت الجلسة. راجع المؤقّت وحاول من جديد.");

export function initialTimer() {
  return {
    revision: 0,
    settings: { focus: 25, short: 5, long: 15, subjectId: "", auto: false, sound: false },
    phase: "focus",
    status: "ready",
    endsAt: null,
    remainingMs: 25 * minute,
    startedAt: null,
    completed: 0,
    focusMs: 0,
    recent: [],
  };
}

function validatedSettings(current, patch, stream) {
  if (
    !patch ||
    typeof patch !== "object" ||
    Array.isArray(patch) ||
    Object.keys(patch).some((k) => !Object.hasOwn(current, k))
  )
    throw invalid();
  const next = { ...current, ...patch };
  if (
    ["focus", "short", "long"].some((k) => !Number.isInteger(next[k]) || next[k] < 1 || next[k] > 180) ||
    typeof next.auto !== "boolean" ||
    typeof next.sound !== "boolean" ||
    (next.subjectId !== "" && !subjectsFor(stream).some((s) => s.id === next.subjectId))
  )
    throw invalid();
  return next;
}

function start(timer, now) {
  timer.startedAt ??= now;
  timer.endsAt = now + timer.remainingMs;
  timer.status = "running";
}

function finish(timer, at, outcome) {
  const elapsed = duration(timer) - timer.remainingMs;
  if (timer.phase === "focus") {
    timer.focusMs += elapsed;
    if (outcome === "completed") timer.completed++;
  }
  if (elapsed > 0) {
    // Keep a bounded timeline and lifetime totals, never emit activity or XP.
    timer.recent = [
      ...timer.recent.slice(-63),
      {
        phase: timer.phase,
        subjectId: timer.settings.subjectId,
        startedAt: timer.startedAt,
        endedAt: at,
        elapsed,
        outcome,
      },
    ];
  }
  if (outcome !== "reset") {
    const longBreak = outcome === "completed" && timer.completed % 4 === 0;
    timer.phase = timer.phase === "focus" ? (longBreak ? "long" : "short") : "focus";
  }
  timer.startedAt = null;
  timer.endsAt = null;
  timer.remainingMs = duration(timer);
  timer.status = "ready";
}

// Pure state transition, with timestamps always supplied by the server.
export function transition(current, command, stream, now) {
  const timer = { ...current };
  const expired = timer.status === "running" && timer.endsAt <= now;
  if (expired) {
    const boundary = timer.endsAt;
    timer.remainingMs = 0;
    finish(timer, boundary, "completed");
    // Catch up within the following interval. Never manufacture a succession
    // of unopened focus sessions after the browser has been closed overnight.
    if (timer.settings.auto && now < boundary + timer.remainingMs) start(timer, boundary);
  } else if (command === null) {
    return current;
  } else {
    if (!command || !Number.isSafeInteger(command.revision) || command.revision < 0) throw invalid();
    if (command.revision !== current.revision) throw conflict();
    const { action, settings } = command;
    if (settings !== undefined && action !== "configure" && action !== "start") throw invalid();
    if (action === "configure" || action === "start") {
      if (timer.status !== "ready") throw conflict();
      timer.settings = validatedSettings(timer.settings, settings ?? {}, stream);
      timer.remainingMs = duration(timer);
      if (action === "start") start(timer, now);
    } else if (action === "pause") {
      if (timer.status !== "running") throw conflict();
      timer.remainingMs = Math.min(timer.remainingMs, timer.endsAt - now);
      timer.status = "paused";
      timer.endsAt = null;
    } else if (action === "resume") {
      if (timer.status !== "paused") throw conflict();
      start(timer, now);
    } else if (action === "reset" || action === "skip") {
      if (timer.status === "running") timer.remainingMs = Math.min(timer.remainingMs, timer.endsAt - now);
      finish(timer, now, action);
    } else throw invalid();
  }
  timer.revision++;
  return timer;
}

export async function syncTimer(user, command = null, now = Date.now()) {
  const owner = user._id;
  const stored = await FocusTimer.findById(owner).select("-_id -owner").lean();
  const current = stored || initialTimer();
  const timer = transition(current, command, user.stream, now);
  if (timer === current) return { timer, now, advanced: false };
  const advanced = current.status === "running" && current.endsAt <= now;
  try {
    const result = await FocusTimer.updateOne(
      { _id: owner, revision: current.revision },
      { $set: timer, $setOnInsert: { owner } },
      { upsert: !stored },
    );
    if (result.matchedCount || result.upsertedCount) return { timer, now, advanced };
  } catch (e) {
    if (e.code !== 11000) throw e;
  }
  if (command === null) {
    const winner = await FocusTimer.findById(owner).select("-_id -owner").lean();
    if (winner) return { timer: winner, now, advanced: false };
  }
  throw conflict();
}
