import { Router } from "express";
import { featureAccess } from "../middleware/subscriptionMiddleware.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { getActivity, pulse, saveSettings } from "../services/studyActivity.js";

const router = Router();
router.use(...featureAccess, (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
router.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await getActivity(req.user));
  }),
);
router.put(
  "/settings",
  asyncHandler(async (req, res) => {
    res.json(await saveSettings(req.user, req.body));
  }),
);
router.post(
  "/pulse",
  asyncHandler(async (req, res) => {
    res.json(await pulse(req.user, req.body));
  }),
);
export default router;
