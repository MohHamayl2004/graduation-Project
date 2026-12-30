import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import { createApp } from "../app.js";
import { signToken } from "../services/tokenService.js";
import User from "../models/User.js";
import { defaults, quietNow, fields, validSetting } from "../../shared/preferences.js";
import { connectTestDatabase, disconnectTestDatabase } from "./helpers/testDatabase.js";
import { notify } from "../services/notices.js";

test("preference fields have independent keys and valid defaults", () => {
  const keys = Object.values(fields).flatMap((group) => Object.keys(group));
  assert.equal(new Set(keys).size, keys.length);
  for (const k of keys) assert.ok(validSetting(k, defaults[k]), k);
});
test("quiet hours cross midnight and end on time", () => {
  const settings = { ...defaults, quiet: true };
  assert.deepEqual(
    ["21:59", "22:00", "00:05", "07:00"].map((t) => quietNow(settings, t)),
    [false, true, true, false],
  );
});
test(
  "settings, student isolation, support lifecycle and server revocation",
  { skip: !process.env.MONGO_URI_TEST },
  async (t) => {
    process.env.JWT_SECRET = randomUUID() + randomUUID();
    await connectTestDatabase();
    t.after(disconnectTestDatabase);
    const app = createApp(),
      password = randomUUID();
    async function account(role = "student") {
      const u = await User.create({
        role,
        fullName: "Test user",
        email: randomUUID() + "@example.invalid",
        passwordHash: await bcrypt.hash(password, 5),
        stream: "scientific",
        city: "رام الله",
        subscription: {
          tier: "free",
          status: "FREE",
          startsAt: new Date(),
          expiresAt: new Date(Date.now() + 86400000),
        },
      });
      return { u, token: await signToken(u._id, role, u.niprasId) };
    }
    const a = await account(),
      b = await account(),
      admin = await account("admin");
    const api = (who, path = "", method = "get", body) =>
      request(app)
        [method]("/api/settings" + path)
        .set("Authorization", "Bearer " + who.token)
        .send(body);
    await api(a, "", "patch", { role: "admin" }).expect(400);
    await api(a, "", "patch", { days: [1, 1] }).expect(400);
    await api(a, "", "patch", { theme: "dark", language: "en", volume: 0.4 }).expect(200);
    assert.equal((await api(a)).body.prefs.theme, "dark");
    assert.equal((await api(b)).body.prefs.theme, "light");
    await api(a, "", "patch", {
      history: false,
      replyLanguage: "en",
      reply: false,
      weakReview: false,
      review: true,
    }).expect(200);
    const { createChat, findOwnChat, listChats, addUserMessage } = await import("../services/tutorChatService.js");
    const chat = await createChat(a.u._id);
    await addUserMessage(chat, "hello");
    assert.equal((await findOwnChat(a.u._id, chat._id)).messages.length, 1);
    assert.equal((await listChats(a.u._id)).length, 0);
    await assert.rejects(findOwnChat(b.u._id, chat._id));
    await api(a, "", "patch", { reply: true }).expect(200);
    await api(a, "/reminders", "post").expect(200);
    await api(a, "/alerts/all", "post").expect(200);
    await api(a, "/support/summary").expect(404);
    const ticket = { type: "board", title: "Test board", text: "Where?", key: randomUUID() };
    const { number } = (await api(a, "/support", "post", ticket).expect(200)).body;
    assert.equal((await api(a, "/support", "post", ticket)).body.number, number);
    await api(a, "/support", "post", {
      ...ticket,
      key: randomUUID(),
      images: ["data:image/jpeg;base64,AA=="],
    }).expect(400);
    const path = "/support/" + number;
    await api(b, path).expect(404);
    await api(b, path, "patch", { action: "reply", text: "spoof" }).expect(404);
    await api(a, path, "patch", { action: "priority", value: "urgent" }).expect(404);
    await api(admin, path, "patch", { action: "note", value: "INTERNAL_TEST" }).expect(200);
    await api(admin, path, "patch", { action: "priority", value: "urgent" }).expect(200);
    await api(admin, path, "patch", { action: "reply", text: "Here" }).expect(200);
    const data = (await api(a, path)).body;
    assert.equal(data.studentUnread, true);
    assert.equal(data.status, "waiting");
    assert.equal(data.privateLog, undefined);
    assert.equal((await api(a, "/alerts")).body.unread, 2);
    await api(a, "/alerts/all", "post").expect(200);
    for (let i = 0; i < 2; i++) await notify(a.u._id, "late", "unique", "late", "/study-plan");
    assert.equal((await api(a, "/alerts")).body.unread, 1);
    await api(a, path, "patch", { action: "reply", text: "Thanks" }).expect(200);
    assert.equal((await api(admin, path)).body.adminUnread, true);
    await api(a, path, "patch", { action: "close" }).expect(200);
    await api(a, path, "patch", { action: "reopen" }).expect(200);
    assert.equal((await api(admin, "/support?priority=urgent&search=" + number)).body.total, 1);
    for (const stars of [2, 5]) await api(a, "/rating", "put", { stars, comment: "Great" }).expect(200);
    assert.equal((await api(admin, "/support/summary")).body.ratings.mean, 5);
    await api(a, "", "patch", defaults).expect(200);
    await api(a, path).expect(200);
    await api(a, "/deletion", "post", { email: a.u.email, password: "wrong" }).expect(403);
    await api(a, "/deletion", "post", { email: a.u.email, password }).expect(200);
    const exp = await api(a, "/export").expect(200);
    assert.doesNotMatch(exp.text, /passwordHash|sessionVersion|answerKey|Bearer/);
    const other = { token: await signToken(a.u._id) };
    const d = (await api(other, "/devices")).body.current;
    await api(b, "/devices/" + d, "delete").expect(400);
    await api(a, "/devices/" + d, "delete").expect(200);
    await api(other).expect(401);
    await request(app)
      .patch("/api/auth/me")
      .set("Authorization", "Bearer " + a.token)
      .send({ current: password, password: randomUUID() })
      .expect(200);
    await api(a).expect(401);
    await api(b, "/devices/all", "delete").expect(200);
    await api(b).expect(401);
  },
);
