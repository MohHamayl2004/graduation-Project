import { Router } from "express";
import bcrypt from "bcrypt";
import wrap from "../middleware/asyncHandler.js";
import { authRateLimit } from "../middleware/authRateLimit.js";
import { ApiError } from "../errors/ApiError.js";
import User from "../models/User.js";
import { forgetTemporary } from "../services/tutorChatService.js";
import AIChat from "../models/AIChat.js";
import Assessment from "../models/LearningAssessment.js";
import { validSetting } from "../../shared/preferences.js";
import { validateSignupInput } from "../validation/authValidation.js";
import { Device } from "../services/devices.js";
import { userDto } from "../services/billingService.js";
import { readPrefs, patchPrefs, Rating } from "../services/preferences.js";
import { enabled } from "../voice/routes.js";
import { Notice, reminders } from "../services/notices.js";
import support, { createTicket } from "./support.js";
import { studySnapshot } from "./selectedStudyRoutes.js";
const router = Router();
function check(ok) {
  if (!ok) throw new ApiError(400, "INVALID_SETTING", "تحقق من البيانات المدخلة");
}
router.use("/support", support);
router.post(
  "/logout",
  wrap(async (req, res) => {
    forgetTemporary(req.user._id);
    await Device.updateOne({ _id: req.device._id }, { $set: { revoked: true } });
    res.json({ ok: true });
  }),
);
router.use((req, res, next) => (req.user.role === "student" ? next() : res.sendStatus(403)));
router.get(
  "/",
  wrap(async (req, res) => {
    const owner = req.user._id;
    const [prefs, assessment, rating] = await Promise.all([
      readPrefs(owner),
      Assessment.findOne({ owner }, "scores cursor completedAt draft.cursor").lean(),
      Rating.findOne({ owner }, "stars comment"),
    ]);
    res.json({ prefs, assessment, rating, enabled: enabled() && userDto(req.user).subscription.canAccess });
  }),
);
router.patch(
  "/",
  wrap(async (req, res) => {
    const b = req.body,
      owner = req.user._id;
    check(b && Object.keys(b).length && Object.entries(b).every(([k, v]) => validSetting(k, v)));
    const p = { ...(await readPrefs(owner)), ...b };
    check(p.from !== p.to && p.rest < p.duration);
    await patchPrefs(owner, b);
    res.json({ ok: true });
  }),
);
router.patch(
  "/account",
  authRateLimit(20),
  wrap(async (req, res) => {
    const { city, stream, birthDate, fullName } = req.body;
    check(typeof fullName === "string" && (stream === req.user.stream || req.body.confirmStream === true));
    validateSignupInput({ city, stream, birthDate, fullName, email: req.user.email, password: "ValidationOnly1" });
    const changes = { city, stream, birthDate },
      filter = { _id: req.user._id, stream: req.user.stream };
    if (fullName.trim() !== req.user.fullName) {
      const now = new Date(),
        until = new Date(now);
      until.setUTCMonth(until.getUTCMonth() + 6);
      filter.$or = [{ nameAvailableAt: null }, { nameAvailableAt: { $lte: now } }];
      Object.assign(changes, { fullName: fullName.trim(), nameChangedAt: now, nameAvailableAt: until });
    }
    const user = await User.findOneAndUpdate(
      filter,
      { $set: changes },
      { returnDocument: "after", runValidators: true },
    );
    check(user);
    res.json({ user: userDto(user) });
  }),
);
router.get(
  "/devices",
  wrap(async (req, res) => {
    const items = await Device.find(
      {
        owner: req.user._id,
        version: req.user.sessionVersion || 0,
        revoked: { $ne: true },
        expiresAt: { $gt: new Date() },
      },
      "signedAt device",
    ).sort({ signedAt: -1 });
    res.json({ items, current: req.device._id });
  }),
);
router.delete(
  "/devices/:id",
  wrap(async (req, res) => {
    if (req.params.id === "all") await User.updateOne({ _id: req.user._id }, { $inc: { sessionVersion: 1 } });
    else {
      check(/^[a-f0-9]{24}$/.test(req.params.id));
      check(
        (await Device.updateOne({ _id: req.params.id, owner: req.user._id }, { $set: { revoked: true } }))
          .matchedCount,
      );
    }
    res.json({ ok: true });
  }),
);
router.post(
  "/deletion",
  authRateLimit(5),
  wrap(async (req, res) => {
    const u = await User.findById(req.user._id).select("+passwordHash");
    if (
      u.googleId ||
      !u.passwordHash ||
      req.body.email !== u.email ||
      typeof req.body.password !== "string" ||
      !(await bcrypt.compare(req.body.password, u.passwordHash))
    )
      throw new ApiError(403, "IDENTITY", "تعذّر تأكيد الهوية");
    const number = await createTicket(u._id, {
      verified: true,
      key: "delete-" + u._id,
      title: "طلب حذف الحساب نهائيًا",
      text: "أطلب حذف حسابي وبياناتي الدراسية. جرى تأكيد الهوية بكلمة المرور.",
      type: "login",
    });
    res.json({ number });
  }),
);
router.get(
  "/export",
  wrap(async (req, res) => {
    const { niprasId, fullName, email, stream, birthDate, city, createdAt, subscription } = userDto(req.user);
    const { plans, marks } = await studySnapshot(req.user);
    res.json({
      niprasId,
      fullName,
      email,
      stream,
      birthDate,
      city,
      createdAt,
      subscription,
      prefs: await readPrefs(req.user._id),
      plans: plans.map(({ form, sessions }) => ({
        form,
        sessions: sessions.map(({ date, start, end, lessonId, lessonTitle, minutes }) => ({
          date,
          start,
          end,
          lessonId,
          lessonTitle,
          minutes,
        })),
      })),
      lessons: marks.map(({ label, state, score, training, quiz, readAt }) => ({
        label,
        state,
        score,
        training,
        quiz,
        readAt,
      })),
    });
  }),
);
router.delete(
  "/chats",
  wrap(async (req, res) => {
    forgetTemporary(req.user._id);
    await AIChat.deleteMany({ owner: req.user._id });
    res.json({ ok: true });
  }),
);
router.put(
  "/rating",
  authRateLimit(18),
  wrap(async (req, res) => {
    const { stars, comment = "" } = req.body;
    check(
      Number.isInteger(stars) && stars >= 1 && stars <= 5 && typeof comment === "string" && comment.length <= 800,
    );
    await Rating.updateOne(
      { owner: req.user._id },
      { $set: { stars, comment: comment.trim() } },
      { upsert: true },
    );
    res.json({ ok: true });
  }),
);
router.post(
  "/reminders",
  authRateLimit(35),
  wrap(async (req, res) => {
    await reminders(req.user, await readPrefs(req.user._id), studySnapshot);
    res.json({ ok: true });
  }),
);
router.get(
  "/alerts",
  wrap(async (req, res) => {
    const owner = req.user._id;
    res.json({
      items: await Notice.find({ owner }, "title url kind at read").sort({ at: -1 }).limit(60),
      unread: await Notice.countDocuments({ owner, read: false }),
    });
  }),
);
router.post(
  "/alerts/:id",
  wrap(async (req, res) => {
    const filter = { owner: req.user._id, read: false };
    if (req.params.id !== "all") {
      check(/^[a-f0-9]{24}$/.test(req.params.id));
      filter._id = req.params.id;
    }
    await Notice.updateMany(filter, { $set: { read: true } });
    res.json({ ok: true });
  }),
);
export default router;
