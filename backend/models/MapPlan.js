import mongoose from "mongoose";
const MapPlan = mongoose.model(
  "MapPlan",
  new mongoose.Schema(
    {
      owner: { type: mongoose.Schema.Types.ObjectId, unique: true, required: true },
      starts: Object,
      configurations: Object,
      curriculumVersion: String,
      placements: Object,
      mastery: Object,
      reportedDone: [String],
      targetGrade: Number,
      examDate: String,
      revision: { type: Number, default: 0 },
      budgets: [Number],
      hour: String,
      sessions: [Object],
      activityProfiles: Object,
      stream: String,
    },
    { timestamps: true, minimize: false },
  ),
);
export default MapPlan;
