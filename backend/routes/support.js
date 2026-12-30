import mongoose from "mongoose";
import { Router } from "express";
import wrap from "../middleware/asyncHandler.js";
import { authRateLimit } from "../middleware/authRateLimit.js";
import { ApiError } from "../errors/ApiError.js";
import User from "../models/User.js";
import { types, priorities, statuses } from "../../shared/preferences.js";
import { Rating } from "../services/preferences.js";
import { notify } from "../services/notices.js";
const id = mongoose.Schema.Types.ObjectId;
const schema = new mongoose.Schema(
  {
    owner: { type: id, ref: "User", required: true },
    number: { type: String, unique: true },
    key: String,
    verifiedDeletion: Boolean,
    title: String,
    type: String,
    context: String,
    status: { type: String, default: "new" },
    priority: { type: String, default: "normal" },
    adminUnread: { type: Boolean, default: true },
    studentUnread: Boolean,
    firstReply: Date,
    messages: [{ text: String, at: Date, admin: Boolean, images: [String] }],
    privateLog: [{ actor: id, at: Date, event: String }],
  },
  { timestamps: true, optimisticConcurrency: true },
);
schema.index({ owner: 1, key: 1 }, { unique: true });
schema.index({ owner: 1, updatedAt: -1 });
schema.index({ updatedAt: -1 });
export const Ticket = mongoose.model("SupportTicket", schema);
function requireValue(valid) {
  if (!valid) throw new ApiError(400, "SUPPORT", "تحقّق من الحقول وحجم الصور");
}
function clean(s, n) {
  requireValue(typeof s === "string" && s.trim().length && s.length <= n);
  return s.trim();
}
function message(b, admin) {
  const images = b.images ?? [];
  requireValue(Array.isArray(images) && images.length <= 3);
  for (const url of images) {
    requireValue(
      typeof url === "string" && url.length < 102400 && /^data:image\/jpeg;base64,[\w+/]+={0,2}$/.test(url),
    );
    const data = Buffer.from(url.slice(23), "base64");
    requireValue(
      data.length > 100 &&
        data.toString("base64") === url.slice(23) &&
        data.readUInt16BE(0) === 0xffd8 &&
        data.readUInt16BE(data.length - 2) === 0xffd9,
    );
    let p = 2,
      frame = false,
      scan = false;
    while (p + 9 < data.length) {
      requireValue(data[p] === 255);
      const m = data[p + 1],
        len = data.readUInt16BE(p + 2);
      requireValue(len >= 2 && p + 2 + len < data.length);
      if (m === 192 || m === 194) {
        frame = true;
        for (const off of [5, 7])
          requireValue(data.readUInt16BE(p + off) > 0 && data.readUInt16BE(p + off) <= 1600);
      }
      if (m === 218) {
        scan = true;
        break;
      }
      p += 2 + len;
    }
    requireValue(frame && scan);
  }
  return { at: new Date(), admin, text: clean(b.text, 3500), images };
}
const router = Router(),
  isAdmin = (r) => r.user.role === "admin";
const scope = (r) => (isAdmin(r) ? {} : { owner: r.user._id });
const access = (r) => ({ ...scope(r), number: r.params.number });
const missing = () => new ApiError(404, "TICKET", "التذكرة غير موجودة");
const publicFields = "number title type status priority studentUnread createdAt updatedAt context";
export async function createTicket(owner, b) {
  requireValue(Object.hasOwn(types, b.type) && typeof b.key === "string" && /^[\w-]{12,64}$/.test(b.key));
  const context = b.context || "";
  requireValue(typeof context === "string" && context.length <= 240 && /^[\p{L}\d :/_.,-]*$/u.test(context));
  const filter = { owner, key: b.key };
  const ticket = new Ticket({
    ...filter,
    verifiedDeletion: b.verified === true,
    title: clean(b.title, 120),
    type: b.type,
    context,
    messages: [message(b, false)],
  });
  ticket.number = "NIP-" + ticket._id.toString().toUpperCase();
  try {
    await ticket.save();
    return ticket.number;
  } catch (e) {
    if (e.code !== 11000) throw e;
    return (await Ticket.findOne(filter)).number;
  }
}
router.post(
  "/",
  authRateLimit(15),
  wrap(async (req, res) => {
    requireValue(!isAdmin(req));
    res.json({ number: await createTicket(req.user._id, { ...req.body, verified: false }) });
  }),
);
router.get(
  "/summary",
  wrap(async (req, res) => {
    if (!isAdmin(req)) throw missing();
    const [counts, unread, ratings, comments] = await Promise.all([
      Ticket.aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            ms: { $sum: { $subtract: ["$firstReply", "$createdAt"] } },
            answered: { $sum: { $cond: ["$firstReply", 1, 0] } },
          },
        },
      ]),
      Ticket.countDocuments({ adminUnread: true }),
      Rating.aggregate([{ $group: { _id: null, count: { $sum: 1 }, mean: { $avg: "$stars" } } }]),
      Rating.find({ comment: { $ne: "" } }, "stars comment updatedAt")
        .sort({ updatedAt: -1 })
        .limit(50),
    ]);
    res.json({ counts, unread, ratings: ratings[0], comments });
  }),
);
router.get(
  "/",
  wrap(async (req, res) => {
    const q = req.query,
      filter = scope(req),
      admin = isAdmin(req);
    for (const [key, allowed] of Object.entries({ type: types, status: statuses, priority: priorities })) {
      if (q[key]) {
        requireValue(Object.hasOwn(allowed, q[key]));
        filter[key] = q[key];
      }
    }
    if (q.group === "open") filter.status = { $nin: ["solved", "closed"] };
    if (q.group === "done") filter.status = { $in: ["solved", "closed"] };
    if (q.search) {
      const pattern = new RegExp(clean(q.search, 90).replace(/[.*+?^\${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ number: pattern }, { title: pattern }];
      if (admin)
        filter.$or.push({
          owner: { $in: await User.distinct("_id", { $or: [{ fullName: pattern }, { email: pattern }] }) },
        });
    }
    for (const [key, op] of [
      ["from", "$gte"],
      ["to", "$lt"],
    ])
      if (q[key]) {
        requireValue(/^\d{4}-\d\d-\d\d$/.test(q[key]) && Number.isFinite(Date.parse(q[key])));
        (filter.createdAt ??= {})[op] = new Date(Date.parse(q[key]) + (key === "to" ? 86400000 : 0));
      }
    const page = Math.min(10000, Math.max(1, parseInt(q.page) || 1));
    const query = Ticket.find(filter, publicFields + (admin ? " owner adminUnread" : ""))
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page - 1) * 12)
      .limit(12);
    if (admin) query.populate("owner", "email fullName");
    res.json({ items: await query.lean(), total: await Ticket.countDocuments(filter) });
  }),
);
router.get(
  "/:number",
  wrap(async (req, res) => {
    const admin = isAdmin(req);
    const query = Ticket.findOne(
      access(req),
      publicFields + " messages" + (admin ? " owner adminUnread verifiedDeletion privateLog" : ""),
    );
    if (admin) query.populate("owner", "email fullName");
    const data = await query.lean();
    if (!data) throw missing();
    res.json(data);
  }),
);
router.post(
  "/:number/read",
  wrap(async (req, res) => {
    await Ticket.updateOne(
      { ...access(req), updatedAt: new Date(req.body.at) },
      { $set: { [isAdmin(req) ? "adminUnread" : "studentUnread"]: false } },
      { timestamps: false },
    );
    res.json({ ok: true });
  }),
);
router.patch(
  "/:number",
  authRateLimit(90),
  wrap(async (req, res) => {
    const t = await Ticket.findOne(access(req));
    if (!t) throw missing();
    const { action, value } = req.body,
      admin = isAdmin(req),
      at = new Date();
    const before = t.status;
    let event;
    if (action === "reply") {
      requireValue(
        t.status !== "closed" &&
          t.messages.length < 200 &&
          t.messages.reduce((n, m) => n + m.images.length, 0) + (req.body.images?.length || 0) <= 36,
      );
      t.messages.push(message(req.body, admin));
      if (admin && !t.firstReply) t.firstReply = at;
      t.status = admin ? "waiting" : "active";
      event = "رد";
    } else if (action === "close") t.status = "closed";
    else if (action === "reopen" && ["closed", "solved"].includes(t.status)) t.status = "active";
    else if (admin && action === "status" && Object.hasOwn(statuses, value)) t.status = value;
    else if (admin && action === "priority" && Object.hasOwn(priorities, value)) {
      t.priority = value;
      event = "priority " + value;
    } else if (admin && action === "note") event = clean(value, 2000);
    else throw missing();
    if (admin)
      t.privateLog.push({
        actor: req.user._id,
        at,
        event: (event || "") + (before !== t.status ? " " + before + " → " + t.status : ""),
      });
    const visible = before !== t.status || action === "reply";
    if (visible) t[admin ? "studentUnread" : "adminUnread"] = true;
    try {
      await t.save();
    } catch (e) {
      if (e.name === "VersionError") throw new ApiError(409, "RELOAD", "تغيّرت التذكرة، حدّث الصفحة");
      throw e;
    }
    if (admin && visible) {
      const link = "/settings?section=support&ticket=" + t.number;
      if (action === "reply")
        await notify(t.owner, "reply", String(t.messages.at(-1)._id), "رد جديد · " + t.title, link);
      if (before !== t.status)
        await notify(
          t.owner,
          "status",
          t.number + ":" + t.__v,
          statuses[t.status].split("|")[0] + " · " + t.title,
          link,
        );
    }
    res.json({ ok: true });
  }),
);
export default router;
