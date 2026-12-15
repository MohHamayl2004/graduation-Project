import { Router } from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import { ApiError } from "../errors/ApiError.js";
import MapPlan from "../models/MapPlan.js";
import { getActivity } from "../services/studyActivity.js";
import { LearningPath, applyStep, pathView, pathKey, curriculum } from "../services/learningPath.js";
const router = Router();
const rules = JSON.parse(process.env.LEARNING_PATH_RULES || "{}");
async function context(user, key) {
  const [plan, record, activity] = await Promise.all([
    MapPlan.findOne({ owner: user._id, stream: user.stream }).lean(),
    LearningPath.findOne(key),
    getActivity(user),
  ]);
  return {
    subjects: curriculum(user.stream),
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
