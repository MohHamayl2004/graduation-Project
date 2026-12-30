import {protect} from "./middleware/authMiddleware.js";
import settings from "./routes/settings.js";
import voiceRoutes from "./voice/routes.js";
import selectedStudyRoutes from "./routes/selectedStudyRoutes.js";
import pathRoutes from "./routes/pathRoutes.js";
import activityRoutes from "./routes/activityRoutes.js";
import focusRoutes from "./routes/focusRoutes.js";
import learningRoutes from "./routes/learningRoutes.js";
import cors from "cors";
import express from "express";
import { errorHandler, notFound } from "./middleware/errorMiddleware.js";
import { createMaterialDownload } from "./controllers/materialController.js";
import createAuthRouter from "./routes/authRoutes.js";
import materialRoutes from "./routes/materialRoutes.js";
import schoolRoutes from "./routes/schoolRoutes.js";
import tutorRoutes from "./routes/tutorRoutes.js";
import speechRoutes from "./routes/speechRoutes.js";
import workspaceRoutes from "./routes/workspaceRoutes.js";
import studyPlanRoutes from "./routes/studyPlanRoutes.js";
import progressRoutes from "./routes/progressRoutes.js";
import lessonBooksRoutes from "./routes/lessonBooksRoutes.js";
import mathUnitRoutes from './routes/mathUnitRoutes.js';
import videoAssessmentRoutes from './routes/videoAssessmentRoutes.js';
import billingRoutes from "./routes/billingRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import { featureAccess } from "./middleware/subscriptionMiddleware.js";

// CORS_ORIGINS=https://mohhamayl2004.github.io (comma-separated) limits the
// browsers that may call the API to the published site. Unset, any origin
// may - which is what local development and the LAN setup rely on.
export function corsOptions(env = process.env) {
  const allowed = String(env.CORS_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean);
  return allowed.length ? { origin: allowed } : {};
}

export function createApp() {
  const app = express();
  app.use((_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
  app.use(cors(corsOptions()));
  app.use("/api/settings",protect,express.json({limit:"320kb"}),settings);
  app.use(express.json());
  app.get("/uploads/:filename", ...featureAccess, createMaterialDownload());
  app.get("/", (_req, res) => res.send("NIPRAS API is running"));
  app.use("/api/auth", createAuthRouter());
  app.use("/api/billing", billingRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/materials", ...featureAccess, materialRoutes);
  app.use("/api/workspaces", ...featureAccess, workspaceRoutes);
  app.use("/api/schools", ...featureAccess, schoolRoutes);
  app.use("/api/tutor/speech", ...featureAccess, speechRoutes);
  app.use("/api/tutor", ...featureAccess, tutorRoutes);
  app.use("/api/study-plan", ...featureAccess, studyPlanRoutes);
  app.use("/api/activity",activityRoutes);
  app.use("/api/focus",focusRoutes);
  app.use("/api/voice", ...featureAccess, voiceRoutes);
  app.use("/api/selected-study", ...featureAccess, selectedStudyRoutes);
  app.use("/api/path",...featureAccess,pathRoutes);
  app.use("/api/learning", ...featureAccess, learningRoutes);
  app.use("/api/progress", ...featureAccess, progressRoutes);
  app.use("/api/lesson-books", ...featureAccess, lessonBooksRoutes);
  app.use('/api/math-unit', ...featureAccess, mathUnitRoutes);
  app.use('/api/lesson-videos', ...featureAccess, videoAssessmentRoutes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
