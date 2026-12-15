import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { sendCode } from "../backend/services/identity.js";
import { unitLessons } from "../backend/services/mathUnitCurriculum.js";
import { rateOfChangeQuiz } from "../src/data/quizzes/rateOfChange.js";
import { startStudyFixture } from "./study-plan-fixture.mjs";
const out = "docs/gamification";
await mkdir(out, { recursive: true });
const { origin, close } = await startStudyFixture();
let browser, page;
try {
  browser = await chromium.launch({
    headless: process.env.NIPRAS_HEADLESS === "1",
    executablePath: process.env.CHROME_PATH,
    args: ["--enable-unsafe-swiftshader", "--window-size=1450,1020"],
  });
  const context = await browser.newContext({
    locale: "ar-PS",
    viewport: { width: 1400, height: 915 },
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  page = await context.newPage();
  page.setDefaultTimeout(13000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("error", e.message);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
  });
  const student = {
    fullName: "طالب نبراس",
    email: "path@example.invalid",
    password: "Nipras-Test-92",
    birthDate: "2008-05-10",
    stream: "scientific",
    city: "نابلس",
  };
  let code, token;
  const api = async (path, data, method = data ? "POST" : "GET") => {
    const response = await context.request.fetch(origin + "/api/" + path, {
      method,
      data,
      headers: token ? { Authorization: "Bearer " + token } : {},
    });
    if (!response.ok())
      throw Error(path + " " + response.status() + " " + (await response.text()).slice(0, 175));
    return response.json();
  };
  await sendCode(student.email, async (value) => {
    code = value;
  });
  await api("auth/verify", { ...student, code });
  const login = async () => {
    token = (await api("auth/login", student)).token;
    await page.goto(origin + "/login");
    await page.evaluate((t) => sessionStorage.setItem("nipras.token", t), token);
  };
  await login();
  const tid = (id) => page.getByTestId(id);
  const shot = async (name) => {
    await page.waitForTimeout(550);
    await page.screenshot({ path: out + "/" + name + ".png" });
  };
  await api("activity/settings", { goal: 1 }, "PUT");
  await page.goto(origin + "/study-plan");
  await page
    .locator('.study-arc-item[data-subject="math"]:not([aria-hidden]) button')
    .first()
    .click({ force: true });
  await tid("save-subject").click();
  await tid("saved").waitFor();
  await page.goto(origin + "/lectures");
  await tid("path-subject-math").waitFor();
  await shot("subjects");
  await tid("path-subject-math").click();
  await tid("path-lesson-math-u1-l1").waitFor();
  await shot("trail");
  await tid("path-lesson-math-u1-l1").click();
  const video = tid("path-video");
  await video.waitFor();
  await page.bringToFront();
  await video.evaluate(async (v) => {
    v.muted = true;
    v.playbackRate = 2;
    await v.play();
  });
  console.log("Real account, plan and playback started");
  await page.waitForTimeout(3200);
  await shot("watch");
  const current = async () => (await api("path")).subjects.find((s) => s.id === "math").units[0].lessons;
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(5000);
    const row = (await current())[0];
    console.log(Math.floor(row.video.watched * 100), (await api("activity")).today);
    if (row.video.completed) break;
    if (await video.evaluate((v) => v.paused && !v.ended)) await video.evaluate((v) => v.play());
  }
  assert.ok((await current())[0].video.completed);
  await video.evaluate((v) => v.pause());
  await page.waitForTimeout(600);
  await page.reload();
  await video.waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="path-video"]')?.currentTime > 200);
  const attempt = async (kind, keys) => {
    await tid("path-" + kind).click();
    for (const [i, key] of keys.entries()) await tid("path-answer-" + i + "-" + key).check({ force: true });
    await tid("path-submit").click();
    await tid("path-feedback").waitFor();
  };
  await attempt(
    "practice",
    unitLessons[0].activities.filter((a) => a.kind === "choice").map((a) => a.correct),
  );
  const answers = rateOfChangeQuiz.questions
    .slice(0, 5)
    .map((q) => q.choices.findIndex((c) => c.key === q.answer));
  await attempt(
    "quiz",
    answers.map((x, i) => (x + 1) % rateOfChangeQuiz.questions[i].choices.length),
  );
  assert.equal((await current())[1].state, "locked");
  await attempt("quiz", answers);
  assert.equal((await current())[1].state, "available");
  await shot("passed");
  await tid("path-next").click();
  const tool = async (name) => page.locator('[data-study-tool="' + name + '"]').click();
  await tool("focus");
  await tid("focus-start").click();
  await page.waitForTimeout(1200);
  assert.equal((await api("focus")).timer.status, "running");
  await page.reload();
  await tool("focus");
  await tid("focus-start").waitFor();
  await shot("timer");
  await tid("focus-start").click();
  await page.keyboard.press("Escape");
  await tool("streak");
  await shot("streak");
  assert.equal((await api("activity")).current, 1);
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"قائمة الحساب"}).click();
  await page.getByRole("menuitem",{name:"تسجيل الخروج"}).click();
  await page.waitForURL(url=>["/","/login"].includes(url.pathname));
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("nipras.token")),null);
  await login();
  await page.goto(origin + "/lectures?subject=math");
  await tid("path-lesson-math-u1-l2").waitFor();
  assert.equal((await api("path")).nextId, "math-u1-l2");
  await page.goto(origin + "/progress");
  await tid("study-records").waitFor();
  await shot("progress");
  assert.equal((await api("learning")).quizzes.length,2);
  assert.ok((await api("learning")).done.includes("math-u1-l1"));
  await page.goto(origin + "/lectures?subject=math");
  await tid("path-lesson-math-u1-l2").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("mobile");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.deepEqual(errors, []);
  console.log(
    "Passed real video, practice, failed and passed quiz, unlock, timer, streak, new login and mobile.",
  );
} catch (e) {
  await page?.screenshot({ path: ".local/game-failure.png" }).catch(() => {});
  throw e;
} finally {
  await browser?.close();
  await close();
}
