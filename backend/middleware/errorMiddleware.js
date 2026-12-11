import { ApiError } from "../errors/ApiError.js";

export const notFound = (req, _res, next) => next(new ApiError(404, "NOT_FOUND", `المسار غير موجود: ${req.originalUrl}`));

export const errorHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) return res.status(error.status).json({ code: error.code, message: error.message });
  if (error.type === "entity.parse.failed") return res.status(400).json({ code: "VALIDATION_ERROR", message: "صيغة الطلب غير صالحة" });
  if (error.type === "entity.too.large") return res.status(413).json({ code: "PAYLOAD_TOO_LARGE", message: "حجم الطلب أكبر من الحد المسموح" });
  if (error.name === "MulterError") return res.status(400).json({ code: "VALIDATION_ERROR", message: "تعذر رفع الملف" });
  if (error?.code === 11000) return res.status(409).json({ code: "CONFLICT", message: "البيانات مسجلة مسبقاً" });
  if (error?.name === "CastError") return res.status(400).json({ code: "VALIDATION_ERROR", message: "المعرف غير صالح" });
  return res.status(res.statusCode === 200 ? 500 : res.statusCode).json({ code: "INTERNAL_ERROR", message: "صار خطأ، حاول مرة ثانية" });
};
