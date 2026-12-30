import {deviceFor} from "../services/devices.js";
import User from "../models/User.js";
import { localSignup, localAddress } from "../config/localSignup.js";
import { ApiError } from "../errors/ApiError.js";
import { verifyToken } from "../services/tokenService.js";
import asyncHandler from "./asyncHandler.js";

export const protect = asyncHandler(async (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) throw new ApiError(401, "AUTH_INVALID", "رمز الدخول مفقود أو غير صالح");
  let decoded;
  try { decoded = await verifyToken(token); } catch { throw new ApiError(401, "AUTH_INVALID", "رمز الدخول مفقود أو غير صالح"); }
  const user = await User.findById(decoded.sub).select("-passwordHash");
  if (user?.localSignupEmail && (!localSignup(req) || user.email !== localAddress(user.localSignupEmail)))
    throw new ApiError(401, "AUTH_INVALID", "هذا الحساب متاح للتجربة المحلية فقط");
  if (!user || (user.sessionVersion || 0) !== (decoded.version || 0) || user.status !== "ACTIVE") throw new ApiError(401, "AUTH_INVALID", "رمز الدخول مفقود أو غير صالح");
  if (decoded.role !== (user.role || "student")) throw new ApiError(401, "AUTH_INVALID", "صلاحيات الجلسة تغيّرت. سجّل الدخول من جديد");
  if (decoded.niprasId && decoded.niprasId !== user.niprasId) throw new ApiError(401, "AUTH_INVALID", "رمز الدخول مفقود أو غير صالح");
  req.device=await deviceFor(token,decoded,req.get("user-agent"));
  if (!req.device || req.device.revoked) throw new ApiError(401,"AUTH_INVALID","انتهت الجلسة");
  req.auth = { userId: decoded.sub, role: decoded.role };
  req.user = user;
  next();
});
