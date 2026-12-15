import { ApiError } from "../errors/ApiError.js";

// The unique owner/lesson index also arbitrates concurrent first submissions.
// A replay within the retained attempt history must not append another answer.
export async function appendAttempts(model, scope, update, eventId) {
  const options = { upsert: true, returnDocument: "after", setDefaultsOnInsert: true };
  if (eventId === undefined) return model.findOneAndUpdate(scope, update, options).lean();
  if (typeof eventId !== "string" || !/^[-\w]{1,80}$/.test(eventId))
    throw new ApiError(400, "INVALID_EVENT", "معرّف المحاولة غير صالح");
  const batch = update.$push.attempts.$each;
  for (const item of batch) item.eventId = eventId;
  const filter = { ...scope, "attempts.eventId": { $ne: eventId } };
  try {
    return await model.findOneAndUpdate(filter, update, options).lean();
  } catch (e) {
    if (e.code !== 11000) throw e;
    const previous = await model.findOne(scope).lean();
    const saved = previous?.attempts.filter((a) => a.eventId === eventId) || [];
    if (!saved.length) {
      const retried = await model.findOneAndUpdate(filter, update, { returnDocument: "after" }).lean();
      if (retried) return retried;
    }
    if (
      saved.length !== batch.length ||
      saved.some((a, i) => a.activityId !== batch[i].activityId || a.answer !== batch[i].answer)
    )
      throw new ApiError(409, "EVENT_CONFLICT", "المحاولة محفوظة بإجابات مختلفة");
    return previous;
  }
}
