import mongoose from "mongoose";
import { subjectsFor } from "../../shared/learningMap.js";
import { ApiError } from "../errors/ApiError.js";
import { videoAsset } from "./learningPath.js";

// One aggregate per authenticated student. _id is the existing user ID, so the
// built-in unique index also serializes first writes on standalone MongoDB.
export const Activity = mongoose.model(
  "StudyActivity",
  new mongoose.Schema(
    {
      _id: mongoose.Schema.Types.ObjectId,
      revision: Number,
      goal: Number,
      timezone: String,
      reminder: String,
      protection: Boolean,
      lastCredit: Number,
      cursors: Object,
      ledger: Object,
    },
    { versionKey: false, minimize: false },
  ),
);

const DEFAULTS = Object.freeze({ goal: 10, timezone: "Asia/Hebron", reminder: "", protection: true });
const kinds = new Set(["video", "book", "practice", "quiz", "revision"]);
const bad = () => new ApiError(400, "INVALID_ACTIVITY", "بيانات نشاط الدراسة غير صالحة.");
const dayMs = 86400000;
const dayOffset = (date, n) => new Date(Date.parse(date) + n * dayMs).toISOString().slice(0, 10);
const seconds = (ms) => Math.floor((ms || 0) / 1000);
const formatters = new Map();
function formatter(zone) {
  if (!formatters.has(zone)) {
    const value = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
    if (formatters.size >= 64) formatters.clear();
    formatters.set(zone, value);
  }
  return formatters.get(zone);
}
function fields(input, allowed) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    !Object.keys(input).length ||
    Object.keys(input).some((key) => !allowed.includes(key))
  )
    throw bad();
}

export function validateSettings(input) {
  fields(input, Object.keys(DEFAULTS));
  const { goal, reminder, timezone, protection } = input;
  if ("goal" in input && (!Number.isInteger(goal) || goal < 1 || goal > 180)) throw bad();
  if (
    "reminder" in input &&
    (typeof reminder !== "string" || !/^(?:([01]\d|2[0-3]):[0-5]\d)?$/.test(reminder))
  )
    throw bad();
  if ("protection" in input && typeof protection !== "boolean") throw bad();
  if ("timezone" in input) {
    if (
      typeof timezone !== "string" ||
      timezone.length > 80 ||
      !/^(UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+)$/.test(timezone)
    )
      throw bad();
    try {
      formatter(timezone);
    } catch {
      throw bad();
    }
  }
}

function validatePulse(user, input) {
  fields(input, ["lessonId", "kind", "sessionId", "seq", "position"]);
  const { lessonId, kind, sessionId, seq, position } = input;
  if (
    !kinds.has(kind) ||
    typeof sessionId !== "string" ||
    !/^[\w-]{8,96}$/.test(sessionId) ||
    !Number.isSafeInteger(seq) ||
    seq < 1
  )
    throw bad();
  if (
    kind === "video" &&
    (lessonId !== "math-u1-l1" ||
      !Number.isFinite(position) ||
      position < 0 ||
      position > videoAsset.duration)
  )
    throw bad();
  if (kind !== "video" && position !== undefined) throw bad();
  const subject = subjectsFor(user.stream).find((s) =>
    s.lessons.some((l) => l.id === lessonId && (kind === "revision" || l.path)),
  );
  if (!subject) throw new ApiError(403, "ACTIVITY_LESSON", "هذا النشاط غير متاح لفرعك.");
  return subject.id;
}

// Reconstruct all runs from immutable historical goal outcomes, never from a
// login counter. A protected date keeps the run alive but earns no extra day.
function streak(ledger, date, protection) {
  let current = 0,
    longest = 0,
    charge = 0,
    previous = null;
  const protectedDates = [];
  const bridge = (next) => {
    if (!previous) return;
    const gap = (Date.parse(next) - Date.parse(previous)) / dayMs;
    if (gap === 2 && charge === 7 && ledger[previous].protection) {
      protectedDates.push(dayOffset(previous, 1));
      charge = 0;
    } else if (gap > 1) current = charge = 0;
  };
  for (const day of Object.keys(ledger).sort()) {
    if (day > date || !ledger[day].met) continue;
    bridge(day);
    previous = day;
    current++;
    charge = Math.min(7, charge + 1);
    longest = Math.max(longest, current);
  }
  if (previous !== date) bridge(date);
  return { current, longest, protectedDates, protectionAvailable: protection && charge === 7 };
}

export function activitySummary(record, now = new Date()) {
  const { goal, timezone, reminder, protection, ledger = {} } = { ...DEFAULTS, ...record };
  const date = formatter(timezone).format(now);
  const totals = [1, 7, 30].map((length) => {
    const subjects = {};
    let ms = 0;
    for (let i = 0; i < length; i++) {
      const row = ledger[dayOffset(date, -i)];
      if (!row) continue;
      ms += row.ms;
      for (const [id, time] of Object.entries(row.subjects)) subjects[id] = (subjects[id] || 0) + time;
    }
    return {
      seconds: seconds(ms),
      subjects: Object.fromEntries(Object.entries(subjects).map(([id, n]) => [id, seconds(n)])),
    };
  });
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = dayOffset(date, i - 6),
      row = ledger[key];
    return { date: key, seconds: seconds(row?.ms), met: Boolean(row?.met), goal: row?.goal ?? goal };
  });
  return {
    date,
    goal,
    timezone,
    reminder,
    protection,
    days,
    ...streak(ledger, date, protection),
    today: totals[0].seconds,
    week: totals[1].seconds,
    month: totals[2].seconds,
    todaySubjects: totals[0].subjects,
    subjects: totals[1].subjects,
    monthSubjects: totals[2].subjects,
  };
}

export async function getActivity(user, now = new Date()) {
  return activitySummary(await Activity.findById(user._id).select("-cursors").lean(), now);
}

// Compare-and-swap protects the single elapsed-time budget across tabs and
// servers. A retry recomputes from the winner, including its session sequence.
async function update(user, now, apply) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const stored = await Activity.findById(user._id).lean();
    const record = { ...DEFAULTS, ledger: {}, cursors: {}, ...stored };
    const changed = {};
    const credited = apply(record, changed);
    if (Object.keys(changed).length) {
      try {
        if (!stored) await Activity.create({ ...record, _id: user._id, revision: 1 });
        else {
          const result = await Activity.updateOne(
            { _id: user._id, revision: stored.revision },
            { $inc: { revision: 1 }, $set: changed },
          );
          if (!result.matchedCount) continue;
        }
      } catch (error) {
        if (!stored && error.code === 11000) continue;
        throw error;
      }
    }
    return { ...activitySummary(record, now), credited: seconds(credited) };
  }
  throw new ApiError(409, "ACTIVITY_RETRY", "تزامن نشاط آخر. أعد المحاولة.");
}

export function saveSettings(user, input, now = new Date()) {
  validateSettings(input);
  return update(user, now, (record, changed) => {
    if (input.timezone && input.timezone !== record.timezone) {
      record.cursors = changed.cursors = {};
    }
    Object.assign(record, input);
    Object.assign(changed, input);
    const date = formatter(record.timezone).format(now);
    const row = record.ledger[date];
    if (row) {
      row.protection = record.protection;
      // A new goal does not erase an earned day. Lowering a target is not
      // itself evidence of studying; a further verified interval is needed.
      if (!row.met) row.goal = record.goal;
      changed["ledger." + date] = row;
    }
  });
}

function credit(record, changed, subject, start, end) {
  const clock = formatter(record.timezone);
  const add = (day, ms) => {
    if (ms <= 0) return;
    const row = (record.ledger[day] ??= {
      goal: record.goal,
      protection: record.protection,
      ms: 0,
      subjects: {},
    });
    row.ms += ms;
    row.subjects[subject] = (row.subjects[subject] || 0) + ms;
    row.met = row.ms >= row.goal * 60000;
    changed["ledger." + day] = row;
  };
  const date = clock.format(start);
  if (date === clock.format(end)) add(date, end - start);
  else {
    // Find local midnight rather than assuming a fixed UTC offset or 24h day.
    let low = start,
      high = end;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      if (clock.format(mid) === date) low = mid;
      else high = mid;
    }
    add(date, high - start);
    add(clock.format(end), end - high);
  }
}

export function pulse(user, input, now = new Date()) {
  const subject = validatePulse(user, input);
  const { sessionId, lessonId, kind, seq, position } = input;
  const key = "s_" + sessionId,
    time = now.getTime();
  return update(user, now, (record, changed) => {
    const previous = record.cursors[key];
    if (previous && (seq <= previous.seq || time < previous.time)) return 0;
    const elapsed = previous ? time - previous.time : 0;
    // An anchor alone never earns time, including after opening a new tab,
    // a refresh, an idle gap, a seek, or changing lesson.
    if (previous && elapsed < 1000) {
      previous.seq = seq;
      changed.cursors = record.cursors;
      return 0;
    }
    record.cursors[key] = { lessonId, kind, seq, time, ...(kind === "video" && { position }) };
    const keys = Object.keys(record.cursors);
    if (keys.length > 64) {
      keys.sort((a, b) => record.cursors[a].time - record.cursors[b].time);
      for (const stale of keys.slice(0, -64)) delete record.cursors[stale];
    }
    changed.cursors = record.cursors;
    if (!previous || elapsed > 30000 || previous.lessonId !== lessonId || previous.kind !== kind) return 0;
    let start = Math.max(previous.time, record.lastCredit || 0);
    if (kind === "video") {
      const advanced = (position - previous.position) * 1000;
      if (advanced < 0.2 * elapsed || advanced > elapsed * 2.05 + 250) return 0;
      // A short burst of playback followed by a pause is not a full interval.
      start = Math.max(start, time - Math.floor(advanced * 4));
    }
    if (start >= time) return 0;
    credit(record, changed, subject, start, time);
    changed.lastCredit = record.lastCredit = time;
    return time - start;
  });
}
