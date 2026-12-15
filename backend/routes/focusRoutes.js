import { Router } from "express";
import { featureAccess } from "../middleware/subscriptionMiddleware.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { syncTimer } from "../services/focusTimer.js";

const router = Router();
router.use(...featureAccess);
router.get(
  "/",
  asyncHandler(async (req, res) => {
    res.set("Cache-Control", "private, no-store").json(await syncTimer(req.user));
  }),
);
router.put(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await syncTimer(req.user, req.body ?? {}));
  }),
);
export default router;
