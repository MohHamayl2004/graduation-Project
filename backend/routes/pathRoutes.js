import { FocusPlan, scope } from "../services/focusedStudy.js";
import { indexedPhysics } from "../../shared/focusedPlan.js";
import { Router } from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import { ApiError } from "../errors/ApiError.js";
import MapPlan from "../models/MapPlan.js";
import { getActivity } from "../services/studyActivity.js";
import { LearningPath, applyStep, pathView, pathKey, curriculum } from "../services/learningPath.js";
const router = Router();
const rules = JSON.parse(process.env.LEARNING_PATH_RULES || "{}");
export async function context(user, key = pathKey(user)) {
  const [plan, record, activity, assigned] = await Promise.all([
    MapPlan.findOne({ owner: user._id, stream: user.stream }).lean(),
    LearningPath.findOne(key),
    getActivity(user),
    FocusPlan.distinct("form.lessonIds",scope(user)),
  ]);
  const subjects = curriculum(user.stream);
  const physics = subjects.find(s => s.id === "physics");
  if (physics && assigned.some(id => id.startsWith("physics-index-"))) {
    const units = indexedPhysics.map(u=>({...u, lessons:u.lessons.filter(l=>assigned.includes(l.id))})).filter(u=>u.lessons.length);
    physics.units.push(...units);
    physics.lessons.push(...units.flatMap(u=>u.lessons));
  }
  return {
    subjects, assigned,
    plan,
    record: record || new LearningPath(key),
    activity,
    rules,
    now: new Date(),
  };
}
router.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
router.get(
  "/",
  asyncHandler(async (req, res) => res.json(pathView(await context(req.user, pathKey(req.user))))),
);
router.post(
  "/:lessonId",
  asyncHandler(async (req, res) => {
    const key = pathKey(req.user);
    for (let attempt = 0; attempt < 4; attempt++) {
      const ctx = await context(req.user, key);
      const result = applyStep(ctx, req.params.lessonId, req.body);
      ctx.record.markModified("nodes");
      ctx.record.markModified("grants");
      try {
        await ctx.record.save();
        return res.json(result);
      } catch (error) {
        if (error.code !== 11000 && error.name !== "VersionError") throw error;
      }
    }
    throw new ApiError(409, "PATH_CHANGED", "حدّث المسار وأعد المحاولة.");
  }),
);
export default router;
