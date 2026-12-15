import test from "node:test";
import assert from "node:assert/strict";
import { emailDelivery, sendCode, consumeCode } from "../services/identity.js";
import { connectTestDatabase, disconnectTestDatabase } from "./helpers/testDatabase.js";

const email = "student@example.invalid";
const settings = { RESEND_API_KEY: "test-only", EMAIL_FROM: "NIPRAS <signup@example.invalid>" };

test("missing signup mail configuration fails before a challenge is created", t => {
  t.mock.method(console, "warn", () => {});
  for (const field of Object.keys(settings)) {
    assert.throws(() => emailDelivery(email, { ...settings, [field]: "  " }), {code:"EMAIL_NOT_CONFIGURED"});
  }
});

test("signup sends the generated code to the intended recipient and keeps provider details private", async t => {
  t.mock.method(console, "warn", () => {});
  await emailDelivery(email, settings, async (url, options) => {
    const payload = JSON.parse(options.body);
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(payload.from, settings.EMAIL_FROM);
    assert.deepEqual(payload.to, [email]);
    assert.match(payload.text, /123456$/);
    return {ok:true};
  })("123456");
  for (const status of [401,403,429,500]) {
    const deliver = emailDelivery(email, settings, async () => ({ok:false,status}));
    await assert.rejects(deliver("123456"), {code:status===401||status===403?"EMAIL_NOT_CONFIGURED":"EMAIL_UNAVAILABLE"});
  }
});

test("failed delivery allows immediate retry and successful codes can be used once", {skip:!process.env.MONGO_URI_TEST}, async t => {
  await connectTestDatabase();
  t.after(disconnectTestDatabase);
  const previous=process.env.JWT_SECRET;
  process.env.JWT_SECRET="only-for-isolated-tests";
  t.after(()=>{if(previous)process.env.JWT_SECRET=previous;else delete process.env.JWT_SECRET;});
  await assert.rejects(sendCode(email,async()=>{throw new Error("network failure");}),{code:"EMAIL_UNAVAILABLE"});
  let issued;
  await sendCode(email,async code=>{issued=code;});
  await consumeCode(email,issued);
  await assert.rejects(consumeCode(email,issued),{code:"INVALID_CODE"});
});
