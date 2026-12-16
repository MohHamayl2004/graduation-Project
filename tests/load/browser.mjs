import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { setTimeout as pause } from "node:timers/promises";
import { chromium } from "playwright";
import { preview } from "vite";
import { withLoadStack } from "./fixture.mjs";

const output = resolve(".local/load-testing/browser-" + new Date().toISOString().replace(/[:.]/g, "-"));
const stages = (process.env.BROWSER_LOAD_STAGES || "1,3,6").split(",").map(Number);
const thinkMs = Number(process.env.BROWSER_THINK_MS || 450);
assert(stages.length > 0 && stages.length <= 4 && stages.every((n, i) => Number.isInteger(n) && n >= 1 && n <= 10 && (!i || n > stages[i - 1])), "Use up to four increasing browser stages of 1–10 users");
assert(Number.isInteger(thinkMs) && thinkMs >= 250 && thinkMs <= 3000, "Browser think time must be 250–3000 ms");
const budgetMs = 3000;
const buildDir = resolve(process.env.NIPRAS_BROWSER_BUILD || ".local/quality-build");
await mkdir(output, { recursive: true });

function percentile(values, quantile) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  return Math.round(ordered[Math.ceil(ordered.length * quantile) - 1]);
}

async function journey(browser, origin, account, stage, index) {
  const mobile = index % 3 === 2;
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  if (process.env.NIPRAS_BROWSER_TRACE === "1") {
    await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
  }
  const deadline = setTimeout(() => context.close().catch(() => {}), 90000);
  let passed = false;
  try {
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/config.js") {
        return route.fulfill({ contentType: "application/javascript", body: "window.NIPRAS_CONFIG = {};" });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.setDefaultNavigationTimeout(12000);
    const timings = {};
    const pageErrors = [];
    const apiFailures = [];
    let networkRequests = 0;
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (url.origin !== origin) return;
      networkRequests++;
      if (url.pathname.startsWith("/api/") && response.status() >= 400) {
        apiFailures.push({ path: url.pathname, status: response.status() });
      }
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    const heapMiB = {};
    async function heap(label) {
      const sample = await cdp.send("Performance.getMetrics");
      const bytes = sample.metrics.find(({ name }) => name === "JSHeapUsedSize")?.value;
      if (bytes != null) heapMiB[label] = Number((bytes / 1024 ** 2).toFixed(2));
    }
    async function measure(label, action) {
      const started = performance.now();
      await action();
      timings[label] = Math.round(performance.now() - started);
    }
    async function go(path) {
      await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    }
    function waitResponse(path, method) {
      const response = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === origin && url.pathname === path && response.request().method() === method;
      });
      response.catch(() => {});
      return response;
    }
    const idle = () => pause(thinkMs + 75 * (index % 3));

    await go("/login");
    await page.locator("#email").fill(account.email);
    await page.locator("#password").fill(account.password);
    await idle();
    await measure("loginToDashboard", async () => {
      const response = waitResponse("/api/auth/login", "POST");
      await page.locator("form button[type=submit]").click();
      assert((await response).ok(), "Login was rejected");
      await page.waitForURL(origin + "/dashboard");
      await page.getByRole("heading", { name: /أهلًا/ }).waitFor();
    });
    const teacher = page.getByRole("button", { name: "فتح قائمة المعلم", exact: true });
    await teacher.waitFor();
    await teacher.click();
    await page.getByRole("button", { name: "إخفاء المعلم", exact: true }).click();
    const identity = await page.evaluate(async () => {
      const token = sessionStorage.getItem("nipras.token");
      const response = await fetch("/api/auth/me", { headers: { Authorization: "Bearer " + token } });
      return (await response.json()).user;
    });
    assert.equal(String(identity?.id ?? identity?._id), String(account.userId), "Browser session returned a different student");
    await heap("dashboard");
    await idle();

    await measure("catalog", async () => {
      await go("/lectures");
      await page.getByRole("heading", { name: /مكتبة الفيديو/ }).waitFor();
    });
    await idle();
    await measure("bookOpen", async () => {
      await go("/lesson/1-1");
      await page.locator('.living-leaf[aria-hidden="false"]').first().waitFor();
    });
    await measure("bookPageSaved", async () => {
      const saved = waitResponse("/api/lesson-books/1-1/progress", "PUT");
      await page.getByRole("button", { name: "الصفحة التالية" }).click();
      assert((await saved).ok(), "Book progress was not saved");
    });
    await heap("book");
    await idle();

    await measure("hostedVideo", async () => {
      await go("/interactive/1-1-stickman");
      const video = page.locator(".lesson-frame-video video");
      await page.waitForFunction(() => document.querySelector(".lesson-frame-video video")?.readyState >= 1);
      await page.getByRole("button", { name: "تشغيل", exact: true }).click();
      await page.waitForFunction(() => document.querySelector(".lesson-frame-video video")?.currentTime > 0);
      await idle();
      await video.evaluate((element) => { element.currentTime = 77; });
      const checkpoint = page.locator(".lq-choice").first();
      await checkpoint.waitFor();
      const saved = waitResponse("/api/progress/checkpoints", "POST");
      await checkpoint.click();
      assert((await saved).ok(), "Video checkpoint was not saved");
      await page.locator(".lq-go").click();
    });
    await heap("video");
    await idle();

    await measure("quizCompleted", async () => {
      await go("/quizzes?quiz=rate-of-change");
      const choices = page.getByRole("group", { name: "الخيارات" }).getByRole("button");
      for (let question = 0; question < 10; question++) {
        await idle();
        await choices.first().click();
        const saved = question === 9 ? waitResponse("/api/progress/quiz-results", "POST") : null;
        await page.getByRole("button", { name: "تحقّق من إجابتك" }).click();
        if (saved) assert((await saved).ok(), "Quiz submission was not saved");
        await page.getByRole("button", { name: question === 9 ? "اعرض النتيجة" : "السؤال التالي" }).click();
      }
    });
    await idle();
    await measure("progress", async () => {
      await go("/progress");
      await page.getByRole("heading", { name: /متابعة التقدم/ }).waitFor();
      const saved = await page.evaluate(async () => {
        const token = sessionStorage.getItem("nipras.token");
        const response = await fetch("/api/progress/overview", { headers: { Authorization: "Bearer " + token } });
        return (await response.json()).metrics;
      });
      assert.equal(saved.quizAttempts, 1, "The student's quiz attempt was missing or duplicated");
      assert.equal(saved.videoAnswered, 1, "The student's checkpoint was missing or duplicated");
    });
    await idle();

    await measure("tutorHistory", async () => {
      const history = waitResponse("/api/tutor/chats", "GET");
      await go("/ai-tutor");
      assert((await history).ok(), "Tutor history could not be loaded");
    });
    await measure("mockTutorStream", async () => {
      await page.getByRole("textbox", { name: "سؤالك للمعلّم الذكي" }).fill("ما متوسط معدل التغير للدالة الخطية؟");
      const stream = page.waitForResponse((response) => response.url().startsWith(origin + "/api/tutor/chats/") &&
        response.url().endsWith("/messages") && response.request().method() === "POST");
      stream.catch(() => {});
      const send = page.getByRole("button", { name: "إرسال السؤال" });
      if (mobile) await send.tap();
      else await send.click();
      const response = await stream;
      assert(response.ok(), "Tutor request was rejected");
      const events = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
      assert(events.some((event) => event.type === "delta") && events.some((event) => event.type === "done"), "Mock tutor stream was incomplete");
      const chat = page.locator("#tutor-chat-messages");
      await chat.waitFor();
      await page.waitForFunction(() => {
        const replies = document.querySelector("#tutor-chat-messages");
        return replies?.textContent?.includes("ما متوسط معدل التغير للدالة الخطية؟") &&
          replies?.textContent?.trim() !== "ما متوسط معدل التغير للدالة الخطية؟" &&
          !document.querySelector('[aria-label="إيقاف الجواب"]');
      });
    });
    await heap("tutor");
    await idle();

    if (viewport.width < 1024) await page.locator(".app-menu-trigger").click();
    const accountMenu = page.getByRole("button", { name: "قائمة الحساب" });
    await accountMenu.scrollIntoViewIfNeeded();
    await pause(500);
    await accountMenu.press("ArrowUp");
    await page.getByRole("menuitem", { name: "تسجيل الخروج" }).waitFor();
    page.once("dialog", dialog => dialog.accept());
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => ["/", "/login"].includes(url.pathname));
    assert.equal(await page.evaluate(() => sessionStorage.getItem("nipras.token")), null);
    assert.deepEqual(pageErrors, [], "Browser exceptions");
    assert.deepEqual(apiFailures, [], "Unexpected real API failures");
    passed = true;
    return { viewport: viewport.width, timings, heapMiB, networkRequests };
  } catch (error) {
    const activePage = context.pages()[0];
    await activePage?.screenshot({ path: join(output, "stage-" + stage + "-user-" + index + ".png"), timeout: 2500 }).catch(() => {});
    throw error;
  } finally {
    clearTimeout(deadline);
    if (process.env.NIPRAS_BROWSER_TRACE === "1") {
      await context.tracing.stop(passed ? undefined : { path: join(output, "stage-" + stage + "-user-" + index + ".zip") }).catch(() => {});
    }
    await context.close();
  }
}

async function runStage(users) {
  return withLoadStack(async ({ apiOrigin, seedAccounts, startMetrics, endMetrics }) => {
    assert.match(apiOrigin, /^http:\/\/127\.0\.0\.1:\d+$/);
    const accounts = await seedAccounts(users);
    assert.equal(new Set(accounts.map((account) => String(account.userId))).size, users);
    const frontend = await preview({
      configFile: false,
      build: { outDir: buildDir },
      preview: { host: "127.0.0.1", port: 0, proxy: { "/api": apiOrigin } }
    });
    const origin = "http://127.0.0.1:" + frontend.httpServer.address().port;
    let browser;
    try {
      browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--enable-unsafe-swiftshader"] });
      const control = await browser.newBrowserCDPSession();
      const delay = monitorEventLoopDelay({ resolution: 25 });
      await startMetrics();
      const initialCpu = process.cpuUsage();
      const started = performance.now();
      let peakRunnerRss = process.memoryUsage().rss;
      let peakBrowserProcesses = 0;
      let samples = 0;
      const timer = setInterval(async () => {
        peakRunnerRss = Math.max(peakRunnerRss, process.memoryUsage().rss);
        const metrics = await control.send("SystemInfo.getProcessInfo").catch(() => null);
        if (metrics) {
          samples++;
          peakBrowserProcesses = Math.max(peakBrowserProcesses, metrics.processInfo.length);
        }
      }, 1000);
      delay.enable();
      let results;
      try {
        results = await Promise.allSettled(accounts.map((account, index) => journey(browser, origin, account, users, index)));
      } finally {
        clearInterval(timer);
        delay.disable();
      }
      const elapsedMs = performance.now() - started;
      const backend = await endMetrics();
      const successful = results.flatMap((item) => item.status === "fulfilled" ? [item.value] : []);
      const failures = results.flatMap((item) => item.status === "rejected" ? [String(item.reason)] : []);
      const cpu = process.cpuUsage(initialCpu);
      const dashboard = successful.map(({ timings }) => timings.loginToDashboard);
      const report = {
        snapshot: process.env.NIPRAS_SNAPSHOT_SHA256, users, passed: successful.length, failed: failures.length, elapsedMs: Math.round(elapsedMs),
        dashboardMs: { p50: percentile(dashboard, 0.5), p95: percentile(dashboard, 0.95), p99: percentile(dashboard, 0.99) },
        generator: {
          rssPeakMiB: Math.round(peakRunnerRss / 1024 ** 2),
          cpuCorePercent: Math.round((cpu.system + cpu.user) / (elapsedMs * 10)),
          eventLoopP95Ms: Math.round(delay.percentile(95) / 1e6), browserSamples: samples, peakBrowserProcesses
        },
        backend, failures, successful
      };
      await writeFile(join(output, "stage-" + users + ".json"), JSON.stringify(report, null, 2));
      return report;
    } finally {
      await browser?.close();
      await new Promise((done) => frontend.httpServer.close(done));
    }
  });
}

for (const users of stages) {
  const stage = await runStage(users);
  console.log(JSON.stringify({ output, users, passed: stage.passed, failed: stage.failed, dashboardMs: stage.dashboardMs, generator: stage.generator }));
  if (stage.failed || stage.dashboardMs.p95 > budgetMs) {
    process.exitCode = 1;
    break;
  }
}
