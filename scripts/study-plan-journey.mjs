// Run from the repository root with CHROME_PATH set and the local study fixture installed.
// All users and records live in a throwaway database. No requests leave the local app.
import assert from "node:assert/strict";
import { mkdir, copyFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { startStudyFixture } from "./study-plan-fixture.mjs";

const output = "docs/study-plan-demo";
const work = ".local/study-plan-journey";
await mkdir(work, { recursive: true });
const fixture = await startStudyFixture();
const { origin, tokens } = fixture;
const viewport = { width: 1440, height: 930 };
const pictures = [];
const errors = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tid = (id) => page.getByTestId(id);
let browser, page, video;

async function openStudent(label, options = {}) {
  const context = await browser.newContext({
    locale: "ar-PS",
    timezoneId: "Asia/Hebron",
    serviceWorkers: "block",
    reducedMotion: "no-preference",
    viewport,
    ...options,
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  await context.addInitScript(
    ({ url, token }) => {
      if (location.origin === url && !sessionStorage.getItem("nipras.token"))
        sessionStorage.setItem("nipras.token", token);
    },
    { url: origin, token: tokens[label] },
  );
  page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.pathname.startsWith("/api/learning") && response.status() >= 400)
      errors.push(url.pathname + " " + response.status());
  });
  await page.goto(origin + "/study-plan");
  return context;
}

async function switchStudent(label) {
  await page.evaluate((token) => sessionStorage.setItem("nipras.token", token), tokens[label]);
  await page.reload();
}

async function checkCount(n) {
  await page.locator('[data-testid="count"][data-configured="' + n + '"]').waitFor({ timeout: 25000 });
}

async function learning() {
  // Read the real, owner-scoped API to distinguish placement evidence from self-report.
  return page.evaluate(async () => {
    const res = await fetch("/api/learning", {
      headers: { Authorization: "Bearer " + sessionStorage.getItem("nipras.token") },
    });
    if (!res.ok) throw new Error("GET /api/learning " + res.status);
    const { plan, mastery, done } = await res.json();
    return { plan, mastery, done };
  });
}

async function capture(name) {
  await page.evaluate(() => document.fonts.ready);
  await wait(460);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, name);
  await page.screenshot({ path: join(work, name + ".png") });
  pictures.push(name);
  await wait(430);
}

const positions = () =>
  page.locator(".study-arc-item").evaluateAll((nodes) => nodes.map((n) => n.style.transform));
const card = (id) =>
  page.locator('.study-arc-item[data-subject="' + id + '"]:not([aria-hidden]) button').first();

async function selectCard(id) {
  const button = card(id);
  await button.waitFor();
  const bounds = await button.boundingBox();
  const track = await page.locator(".study-arc-track").boundingBox();
  if (bounds.x < track.x || bounds.x + bounds.width > track.x + track.width) {
    // Keyboard navigation centers an off-screen subject without scrolling the whole page.
    await page.keyboard.press("Tab");
    await button.focus();
    await page.keyboard.press("Enter");
  } else {
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await wait(350);
    await button.click();
  }
  await tid("mode-zero").waitFor();
}

async function save(action = "save-subject") {
  await tid(action).click();
  await tid("saved").waitFor();
  return (await learning()).plan;
}

async function close() {
  await tid("close-dialog").click();
  await tid("saved").waitFor({ state: "hidden" });
}

function verifyBudget(plan) {
  const minutes = (stamp) => Number(stamp.slice(0, 2)) * 60 + Number(stamp.slice(3));
  const dates = new Map();
  assert.ok(plan.sessions.length);
  for (const task of plan.sessions) {
    const used = dates.get(task.date) || { minutes: 0, end: 0 };
    assert.ok(minutes(task.start) >= used.end, "Sessions must not overlap");
    used.end = minutes(task.end);
    used.minutes += used.end - minutes(task.start);
    assert.ok(used.minutes <= plan.budgets[new Date(task.date).getUTCDay()]);
    dates.set(task.date, used);
  }
}

async function scientific() {
  await checkCount(0);
  await page.bringToFront();
  await page.evaluate(() => document.fonts.ready);
  await wait(700);
  await page.mouse.move(680, 450);
  await page.mouse.move(20, 20);
  assert.equal(await page.locator(".study-arc").evaluate((node) => getComputedStyle(node).direction), "rtl");
  const initial = await positions();
  await wait(600);
  assert.equal(await page.evaluate(() => document.visibilityState), "visible");
  assert.notDeepEqual(await positions(), initial, "Automatic motion");
  await capture("subjects");
  const math = card("math");
  const box = await math.boundingBox();
  await math.hover({ force: true });
  await wait(100);
  const frozen = await positions();
  await wait(600);
  assert.deepEqual(await positions(), frozen, "Hover freezes the full track");
  const lifted = await page
    .locator(".study-arc-item:hover .study-arc-lift")
    .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
  assert.ok(lifted <= -20 && lifted >= -30, "Hovered subject must rise");
  await page.mouse.move(20, 20);
  await wait(450);
  assert.notDeepEqual(await positions(), frozen, "Resumes from the prior phase");

  await selectCard("math");
  await capture("from-zero");
  await tid("mode-continue").click();
  await tid("unit").selectOption("math-u1");
  await tid("lesson").selectOption("math-u1-l2");
  await tid("topic").selectOption("math-u1-l2-t3");
  await capture("starting-point");
  await tid("start-test").click();
  await tid("answer-0").first().waitFor();
  await capture("assessment");
  const questionCount = await page
    .locator('[data-testid^="answer-"]')
    .evaluateAll((nodes) => new Set(nodes.map((button) => button.dataset.testid)).size);
  assert.ok(questionCount >= 5 && questionCount <= 10);
  for (let i = 0; i < questionCount; i++) {
    const choices = tid("answer-" + i);
    await choices.nth(i % (await choices.count())).click();
    await wait(250);
  }
  const first = await save();
  const mathConfig = first.configurations.math;
  assert.equal(mathConfig.topicId, "math-u1-l2-t3");
  assert.equal(mathConfig.placement.status, "completed");
  assert.equal(mathConfig.placement.total, questionCount);
  assert.equal(first.mastery["math-u1-l1"].answered, questionCount);
  assert.ok(first.sessions.some((s) => s.kind === "revision"));
  assert.ok(first.sessions.some((s) => s.topicId === mathConfig.topicId));
  await capture("feedback");
  await close();
  await checkCount(1);

  await selectCard("physics");
  const combined = await save();
  assert.equal(combined.configurations.physics.mode, "zero");
  assert.equal(combined.configurations.physics.lessonId, "physics-u1-l1");
  assert.ok(combined.sessions.some((s) => s.subjectId === "math"));
  assert.ok(combined.sessions.some((s) => s.subjectId === "physics"));
  verifyBudget(combined);
  await close();
  await checkCount(2);
  await tid("edit-math").evaluate((node) => node.scrollIntoView({ block: "center", behavior: "smooth" }));
  await capture("schedule");
  const physicsRow = page.locator(".map-row").filter({ has: tid("edit-physics") });
  await physicsRow.getByText("متابعة الدراسة").click();
  await page.getByText("درست هذا الدرس من كتابي").click();
  await tid("saved").waitFor();
  await close();
  assert.ok(Number(await physicsRow.locator("progress").getAttribute("value")) > 0);
  await capture("reading-progress");
  await tid("edit-math").click();
  assert.equal(await tid("lesson").inputValue(), "math-u1-l2");
  assert.equal(await tid("topic").inputValue(), mathConfig.topicId);
  await tid("lesson").selectOption("math-u1-l3");
  await wait(500);
  const edited = await save("skip-test");
  assert.equal(edited.configurations.math.placement.status, "skipped");
  assert.deepEqual(edited.configurations.math.selfReported, ["math-u1-l1", "math-u1-l2"]);
  assert.deepEqual(edited.mastery, first.mastery);
  assert.ok(!edited.mastery["math-u1-l2"]);
  verifyBudget(edited);
  await close();
  await page.reload();
  await checkCount(2);
  const restored = await learning();
  assert.deepEqual(restored.done, []);
  assert.deepEqual(restored.plan.reportedDone, ["physics-u1-l1"]);
  assert.deepEqual(restored.mastery, first.mastery);
  assert.equal(restored.plan.starts.math, "math-u1-l3");
  assert.equal(restored.plan.starts.physics, "physics-u1-l1");
  await capture("restored");
  console.log("Scientific, assessment, shared budget, skip, edit and reload passed");
}

async function coverage() {
  await switchStudent("sharia");
  await checkCount(0);
  await capture("sharia");
  await selectCard("literature");
  await tid("mode-continue").click();
  await tid("term").selectOption("الفصل الثاني");
  await tid("unit").selectOption("literature-u6");
  await capture("semester");
  const plan = await save();
  assert.equal(plan.configurations.literature.lessonId, "literature-u6-l1");
  assert.equal(plan.configurations.literature.placement.status, "unavailable");
  await close();
  await switchStudent("hotel");
  await page.locator(".map-empty").waitFor();
  assert.equal(await page.locator(".study-arc-item").count(), 0);
  await capture("no-coverage");
  console.log("Sharia semester, unit start and unavailable curriculum passed");
}

async function mobile() {
  const context = await openStudent("scientific", {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await checkCount(2);
  assert.equal((await learning()).plan.starts.math, "math-u1-l3");
  await capture("phone");
  const channel = await context.newCDPSession(page);
  const bounds = await page.locator(".study-arc-track").boundingBox();
  const swipe = async (type, x) =>
    channel.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: bounds.y + 130 }] : [],
    });
  const before = await positions();
  await swipe("touchStart", 95);
  for (let x = 115; x <= 295; x += 20) await swipe("touchMove", x);
  await swipe("touchEnd");
  assert.notDeepEqual(await positions(), before);
  assert.equal(await tid("mode-zero").count(), 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await wait(250);
  const still = await positions();
  await wait(500);
  assert.deepEqual(await positions(), still);
  await tid("edit-math").tap();
  await tid("lesson").waitFor();
  await capture("phone-configuration");
  await context.close();
  console.log("Fresh session, touch, reduced motion and mobile viewport passed");
}

try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    headless: false,
    args: ["--enable-unsafe-swiftshader", "--disable-background-networking", "--window-size=1440,1020"],
  });
  const desktop = await openStudent("scientific", { recordVideo: { dir: work, size: viewport } });
  video = page.video();
  await scientific();
  await coverage();
  await desktop.close();
  await mobile();
  const other = await openStudent("other");
  await checkCount(0);
  assert.equal((await learning()).plan, null);
  await other.close();
  assert.deepEqual(errors, []);
  await mkdir(output, { recursive: true });
  for (const name of pictures) await copyFile(join(work, name + ".png"), join(output, name + ".png"));
  await video.saveAs(join(output, "journey.webm"));
  console.log("Account isolation passed. Saved", pictures.length, "screenshots and headed Chrome recording.");
} catch (error) {
  if (page && !page.isClosed())
    await page.screenshot({ path: join(work, "failure.png"), timeout: 3000 }).catch(() => {});
  throw error;
} finally {
  try {
    await browser?.close();
  } finally {
    await fixture.close();
  }
}
