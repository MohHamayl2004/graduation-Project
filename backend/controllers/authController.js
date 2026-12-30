import { randomBytes } from "node:crypto";
import { localSignup, localAddress } from "../config/localSignup.js";
import { consumeCode, sendCode, googleIdentity } from "../services/identity.js";
import { emailOfInput, validatePassword } from "../validation/authValidation.js";
import bcrypt from "bcrypt";
import User from "../models/User.js";
import asyncHandler from "../middleware/asyncHandler.js";
import {deviceFor} from "../services/devices.js";
import { signToken,verifyToken } from "../services/tokenService.js";
import { authContext, registerStudent } from "../services/registrationService.js";
import { validateLoginInput, validateSignupInput } from "../validation/authValidation.js";
import { ApiError } from "../errors/ApiError.js";

const responseFor = async (user, includeToken = true,req) => {
  const token=includeToken?await signToken(user._id,user.role||"student",user.niprasId,user.sessionVersion):null;
  if(token)await deviceFor(token,await verifyToken(token),req.get("user-agent"));
  return ({
  ...(await authContext(user)),
  ...(includeToken
    ? {token} : {}),
});};
function student(body) {
  const input = validateSignupInput({ ...body, subscriptionTier: "free" });
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(input.email))
    throw new ApiError(400, "EMAIL", "تحقق من البريد الإلكتروني");
  return input;
}
const conflict = () =>
  new ApiError(409, "EMAIL_ALREADY_EXISTS", "البريد مسجل مسبقًا. استخدم طريقة الدخول الأصلية.");
export const signup = asyncHandler(async (req, res) => {
  const input = student(req.body);
  const { email } = input;
  if (await User.exists({ email })) throw conflict();
  if (localSignup(req)) {
    const user = await registerStudent({ ...input, email: localAddress(email) }, { localSignupEmail: email });
    return res.status(201).json({ registered: true, local: true, ...await responseFor(user,true,req) });
  }
  await sendCode(email);
  res.status(202).json({ expiresIn: 600 });
});
export const verify = asyncHandler(async (req, res) => {
  const input = student(req.body);
  await consumeCode(input.email, req.body.code);
  const user = await registerStudent(input);
  res.status(201).json({ verified: true, ...await responseFor(user,true,req) });
});
export const google = asyncHandler(async (req, res) => {
  const identity = await googleIdentity(req.body.credential);
  const email = emailOfInput(identity.email);
  let user = await User.findOne({ googleId: identity.sub });
  if (!user) {
    if (await User.exists({ email })) throw conflict();
    if (!req.body.profile) return res.json({ needsProfile: true, email, fullName: identity.name });
    const input = student({ ...req.body.profile, email, password: randomBytes(30).toString("hex") });
    user = await registerStudent({ ...input, googleId: identity.sub });
  }
  if (user.status !== "ACTIVE" || user.email !== email)
    throw new ApiError(403, "ACCOUNT_INACTIVE", "تعذّر الدخول لهذا الحساب");
  res.json(await responseFor(user,true,req));
});
export function sixMonths(date) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + 6, 1);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0));
  next.setUTCDate(Math.min(last.getUTCDate(), date.getUTCDate()));
  return next;
}
export const profile = asyncHandler(async (req, res) => {
  const filter = { _id: req.user._id };
  let change;
  if (req.body.password !== undefined) {
    const password = validatePassword(req.body.password);
    const account = await User.findById(req.user._id).select("+passwordHash");
    if (
      account.googleId ||
      typeof req.body.current !== "string" ||
      !(await bcrypt.compare(req.body.current, account.passwordHash))
    )
      throw new ApiError(403, "PASSWORD", "تحقق من كلمة المرور الحالية أو استخدم إعدادات Google");
    filter.passwordHash = account.passwordHash;
    change = { $set: { passwordHash: await bcrypt.hash(password, 12) }, $inc: { sessionVersion: 1 } };
  } else {
    const name = String(req.body.fullName || "").trim();
    if (name.length < 2 || name.length > 120 || name === req.user.fullName)
      throw new ApiError(400, "NAME", "أدخل اسمًا جديدًا صالحًا");
    const now = new Date();
    filter.$or = [{ nameAvailableAt: null }, { nameAvailableAt: { $lte: now } }];
    change = { $set: { fullName: name, nameChangedAt: now, nameAvailableAt: sixMonths(now) } };
  }
  const user = await User.findOneAndUpdate(filter, change, { returnDocument: "after", runValidators: true });
  if (!user) throw new ApiError(409, "PROFILE_LOCK", "تعذّر التغيير. يمكن تعديل الاسم مرة كل ستة أشهر.");
  res.json(await responseFor(user, false));
});
export const login = asyncHandler(async (req, res) => {
  const { email, password } = validateLoginInput(req.body);
  let user = await User.findOne({ email }).select("+passwordHash");
  if (user?.localSignupEmail) user = null;
  if (!user && localSignup(req)) {
    user = await User.findOne({ email: localAddress(email), localSignupEmail: email }).select("+passwordHash");
  }
  // Legacy $2y$ hashes use the same bcrypt algorithm as $2b$.
  const hash = user?.passwordHash?.replace(/^\$2y\$/, "$2b$");
  if (user?.googleId || !hash || !(await bcrypt.compare(password, hash)))
    throw new ApiError(401, "AUTH_INVALID", "البريد الإلكتروني أو كلمة المرور غير صحيحة");
  if (user.status !== "ACTIVE") throw new ApiError(403, "ACCOUNT_INACTIVE", "الحساب غير نشط");
  res.json(await responseFor(user,true,req));
});
export const me = asyncHandler(async (req, res) => res.json(await responseFor(req.user, false)));
