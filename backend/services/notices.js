import mongoose from "mongoose";
import { localDate, localClock } from "../../shared/learningMap.js";
import { dayAgenda } from "../../shared/dayAgenda.js";
import { quietNow } from "../../shared/preferences.js";
import { effectiveSubscription } from "../../shared/subscriptions.js";
import { getActivity } from "./studyActivity.js";
import { readPrefs } from "./preferences.js";
import Material from "../models/Material.js";
const schema = new mongoose.Schema({
  owner: mongoose.Schema.Types.ObjectId,
  kind: String,
  key: String,
  title: String,
  url: String,
  read: { type: Boolean, default: false },
  at: { type: Date, default: Date.now },
});
schema.index({ owner: 1, kind: 1, key: 1 }, { unique: true });
schema.index({ owner: 1, at: -1 });
export const Notice = mongoose.model("StudentNotice", schema);
export async function notify(owner, kind, key, title, url, p) {
  p ??= await readPrefs(owner);
  if (!p[kind]) return;
  await Notice.updateOne({ owner, kind, key }, { $setOnInsert: { title, url } }, { upsert: true });
}
const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
export async function reminders(user, p, snapshot) {
  const today = localDate(),
    time = localClock(),
    sub = effectiveSubscription(user);
  if (quietNow(p, time)) return;
  const tasks = [],
    add = (kind, key, title, url = "/study-plan") => tasks.push(notify(user._id, kind, key, title, url, p));
  if (sub.remainingDays <= 3 && sub.expiresAt)
    add("expiry", String(sub.expiresAt), "راجع موعد انتهاء اشتراكك", "/settings?section=billing");
  if (sub.canAccess) {
    const [data, activity, materials] = await Promise.all([
      snapshot(user),
      getActivity(user),
      Material.find({ userId: user._id, uploadedAt: { $gte: new Date(Date.now() - 86400000) } })
        .select("_id title")
        .limit(5),
    ]);
    for (const m of materials) add("content", String(m._id), "مادة جديدة · " + m.title, "/analysis");
    const { late, pending } = dayAgenda(data, today);
    if (late.length) add("late", today, "لديك " + late.length + " أنشطة متراكمة");
    for (const { s, a, url, lock } of pending) {
      const key = [today, s.lessonId, s.start].join(":");
      const where = lock ? "/study-plan" : url;
      if (s.start && mins(s.start) - mins(time) <= p.lead && time <= (s.end || s.start))
        add("study", key, "موعد الدراسة · " + s.lessonTitle + " " + s.start, where);
      if (s.review) add("review", key, "مراجعة · " + s.lessonTitle, where);
      if (["exam", "quiz", "test"].includes(a.id)) add("tests", key, a.title + " · " + s.lessonTitle, where);
    }
    if (activity.current && time >= "17:00" && !activity.today) add("streak", today, "حافظ على سلسلة دراستك");
    if (activity.week && new Date(today + "T12:00Z").getUTCDay() === 5)
      add(
        "weekly",
        today,
        "درست هذا الأسبوع " + Math.floor(activity.week / 60) + " دقيقة · راجع تقدمك",
        "/progress",
      );
    for (const m of data.marks)
      if (m.quiz?.at && localDate(new Date(m.quiz.at)) === today)
        add("award", today + m.id, "أنهيت اختبار " + m.label, "/progress");
  }
  await Promise.all(tasks);
}
