import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const { test, expect } = await import(pathToFileURL(join(process.env.NIPRAS_VISUAL_TOOLS, "node_modules/@playwright/test/index.mjs")).href);
const { accounts, origin, panelOrigin, key } = JSON.parse(process.env.VISUAL_INPUT);
const [left, top, width, height] = (process.env.NIPRAS_VISUAL_SCREEN || "0,0,1280,752").split(",").map(Number);
const typing = Number(process.env.NIPRAS_VISUAL_TYPING_MS || 30);
const think = Number(process.env.NIPRAS_VISUAL_THINK_MS || 1800);
if (!Number.isInteger(typing) || typing < 0 || typing > 100 || !Number.isInteger(think) || think < 0 || think > 10000) {
  throw Error("Typing delay must be 0–100 ms and think time 0–10000 ms.");
}
const output = process.env.NIPRAS_VISUAL_OUTPUT;
const journeys = ["Course and lesson", "Interactive books", "Video checkpoints", "Tutor and floating teacher", "Study plan", "Invalid credentials and refresh", "Quiz and progress", "Session recovery"];

for (const [index, account] of accounts.entries()) {
  const id = index + 1;
  const journey = process.env.NIPRAS_VISUAL_JOURNEYS === "extended" ? id + 4 : id;
  test("Student " + id + " · " + journeys[journey - 1], async ({ page, context }, info) => {
    let steps = 0;
    let stopped = false;
    const errors = [];
    const events = [];
    const pending = new Set();
    async function send(data) {
      const response = await fetch(panelOrigin + "/event", {
        method: "POST", headers: { "x-visual-key": key }, body: JSON.stringify({ id, ...data }), signal: AbortSignal.timeout(3000)
      });
      return (await response.json()).phase;
    }
    function notify(data) {
      const call = send(data).catch(() => {});
      pending.add(call);
      call.finally(() => pending.delete(call));
    }
    async function gate() {
      for (;;) {
        const phase = await send({});
        if (phase === "running") return;
        if (phase === "stopping") {
          stopped = true;
          throw Error("Demonstration stopped from the control panel or resource watchdog");
        }
        await delay(300);
      }
    }
    function recordError(type, message) {
      errors.push({ type, message });
      notify({ error: true });
    }
    const relative = (url) => new URL(url).pathname;
    function observe(path, method = "GET") {
      const response = page.waitForResponse(res => relative(res.url()) === path && res.request().method() === method);
      response.catch(() => {});
      return response;
    }
    const go = async (path) => {
      await page.goto(origin + path, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(new RegExp(path.split("?")[0].replaceAll("/", "\\/") + "(?:[?#]|$)"));
    };
    const button = (name) => page.getByRole("button", { name, exact: true });
    async function step(action, run) {
      await gate();
      await send({ action, page: relative(page.url()), state: "running" });
      await test.step(action, run);
      await page.screenshot({ path: join(output, "preview-" + id + ".jpg"), type: "jpeg", quality: 55 }).catch(() => {});
      await send({ steps: ++steps, page: relative(page.url()) });
      await delay(think);
    }
    async function login(password, valid) {
      await page.locator("#email").fill("");
      await page.locator("#email").pressSequentially(account.email, { delay: typing });
      await page.locator("#password").fill("");
      await page.locator("#password").pressSequentially(password, { delay: typing });
      const result = observe("/api/auth/login", "POST");
      await page.locator("form button[type=submit]").click();
      const response = await result;
      expect(response.status()).toBe(valid ? 200 : 401);
      if (valid) {
        expect((await response.json()).user._id).toBe(account.userId);
        await expect(page).toHaveURL(origin + "/dashboard");
        await expect(page.getByRole("heading", { name: /أهلًا/ })).toBeVisible();
      } else {
        await expect(page.getByRole("alert")).toBeVisible();
      }
    }

    try {
      const columns = accounts.length === 4 ? 2 : accounts.length === 6 ? 3 : 4;
      const cellWidth = Math.floor(width / columns);
      const cellHeight = Math.floor(height / 2);
      const cdp = await context.newCDPSession(page);
      const { windowId } = await cdp.send("Browser.getWindowForTarget");
      await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
      await cdp.send("Browser.setWindowBounds", { windowId, bounds: {
        left: left + index % columns * cellWidth, top: top + Math.floor(index / columns) * cellHeight,
        width: cellWidth, height: cellHeight
      } });
      await info.attach("Display bounds", { body: JSON.stringify(await cdp.send("Browser.getWindowBounds", { windowId })), contentType: "application/json" });
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === "/config.js") return route.fulfill({ contentType: "application/javascript", body: "window.NIPRAS_CONFIG = {};" });
        return route.continue();
      });
      await context.addInitScript(({ id }) => {
        addEventListener("DOMContentLoaded", () => {
          const cursor = document.createElement("span");
          const badge = document.createElement("span");
          badge.textContent = "Student " + id + " · synthetic";
          badge.style.cssText = "position:fixed;top:0;left:0;background:#123534;color:#fff;font:12px system-ui;padding:4px 9px;z-index:2147483647;pointer-events:none";
          cursor.style.cssText = "position:fixed;display:none;width:15px;height:15px;border:2px solid white;background:#fd8d3c;border-radius:50%;z-index:2147483647;transform:translate(-50%,-50%);pointer-events:none";
          document.documentElement.append(badge, cursor);
          addEventListener("pointermove", e => Object.assign(cursor.style, { display: "block", left: e.clientX + "px", top: e.clientY + "px" }), true);
          addEventListener("click", () => cursor.animate([{ boxShadow: "0 0 0 0 #fba257" }, { boxShadow: "0 0 0 17px #fba25700" }], 450), true);
        });
      }, { id });
      page.on("pageerror", error => recordError("page", error.message));
      page.on("console", message => {
        if (message.type() === "error") recordError("console", message.text());
      });
      page.on("requestfailed", req => events.push({ path: relative(req.url()), failure: req.failure()?.errorText }));
      page.on("requestfinished", async req => {
        if (new URL(req.url()).origin !== origin) return;
        const response = await req.response();
        const path = relative(req.url());
        const status = response?.status();
        const { responseEnd, requestStart } = req.timing();
        const ms = Math.max(0, responseEnd - Math.max(0, requestStart));
        if (status >= 400) events.push({ path, status });
        notify({ request: { status, ms, login: path === "/api/auth/login" } });
      });
      page.on("framenavigated", frame => {
        if (frame === page.mainFrame()) notify({ page: relative(frame.url()) });
      });
      await go("/login");
      await send({ state: "ready", action: journeys[journey - 1] });
      if (journey === 6) await step("Reject an incorrect password", () => login("Fixture-incorrect-password", false));
      await step("Sign in and open the dashboard", () => login(account.password, true));

      if (journey === 1) {
        await step("Browse the course library", async () => {
          await go("/lectures");
          await expect(page.getByRole("heading", { name: /مكتبة الفيديو/ })).toBeVisible();
          await page.locator('a[href*="subject="]').first().click();
          await expect(page).toHaveURL(/subject=/);
        });
        await step("Open Lesson 1-1", async () => {
          await go("/lesson/1-1");
          await expect(page.locator('.living-leaf[aria-hidden="false"]').first()).toBeVisible();
        });
      }
      if (journey === 2) {
        await step("Open the math book and turn a page", async () => {
          await go("/lesson/1-1");
          await button("فتح قائمة المعلم").click();
          await button("إخفاء المعلم").click();
          const saved = observe("/api/lesson-books/1-1/progress", "PUT");
          await button("الصفحة التالية").click();
          expect((await saved).ok()).toBeTruthy();
        });
        await step("Open and close a physics experiment", async () => {
          await go("/book/physics");
          const demo = page.getByRole("button", { name: /جرّب:/ }).first();
          for (let count = 0; count < 12 && !(await demo.isVisible()); count++) {
            await button("الصفحة التالية").click();
            await delay(250);
          }
          await demo.click();
          const close = page.getByRole("button", { name: /إغلاق التجربة/ }).last();
          await expect(close).toBeVisible();
          await close.click();
          await expect(close).toHaveCount(0);
        });
      }
      if (journey === 3) {
        await step("Play the educational video", async () => {
          await go("/interactive/1-1-stickman");
          await button("تشغيل").click();
          await expect.poll(() => page.locator(".lesson-frame-video video").evaluate(video => video.currentTime)).toBeGreaterThan(0);
        });
        await step("Answer a timestamped question and resume", async () => {
          const video = page.locator(".lesson-frame-video video");
          await video.evaluate(element => { element.currentTime = 77; });
          const saved = observe("/api/progress/checkpoints", "POST");
          await page.locator(".lq-choice").first().click();
          expect((await saved).ok()).toBeTruthy();
          await page.locator(".lq-go").click();
          await expect.poll(() => video.evaluate(element => !element.paused)).toBeTruthy();
        });
      }
      if (journey === 4) {
        await step("Ask the tutor a study question · simulated AI", async () => {
          await go("/ai-tutor");
          const question = page.getByRole("textbox", { name: "سؤالك للمعلّم الذكي" });
          await question.pressSequentially("ما مفهوم المشتقة؟", { delay: typing });
          await button("إرسال السؤال").click();
          await expect(page.locator("#tutor-chat-messages")).toContainText("Synthetic tutor response.");
        });
        await step("Verify saved conversation after refresh", async () => {
          const history = observe("/api/tutor/chats");
          await page.reload({ waitUntil: "domcontentloaded" });
          expect((await (await history).json()).chats).toHaveLength(1);
          await expect(page.getByText("ما مفهوم المشتقة؟", { exact: true }).first()).toBeVisible();
        });
        await step("Open and close the floating teacher menu", async () => {
          await button("فتح قائمة المعلم").click();
          await expect(page.getByRole("dialog", { name: "قائمة المعلم الذكي" })).toBeVisible();
          await button("إغلاق القائمة").click();
          await expect(page.getByRole("dialog", { name: "قائمة المعلم الذكي" })).toBeHidden();
        });
      }
      if (journey === 5) await step("Open the study plan", async () => {
        await go("/study-plan");
        await expect(page.getByRole("heading", { name: "الخطة الدراسية" })).toBeVisible();
        await expect(page.getByRole("heading", { name: /استبيان فارك/ })).toBeVisible();
        await page.getByRole("checkbox").first().check();
        await button("حفظ والمتابعة لاحقًا").click();
        await expect(page.getByRole("status").filter({ hasText: "تم حفظ إجاباتك" })).toBeVisible();
        await page.reload({ waitUntil: "domcontentloaded" });
        await expect(page.getByRole("checkbox").first()).toBeChecked();
      });
      if (journey === 6) await step("Refresh and reopen the course library", async () => {
        await page.reload();
        await expect(page.getByRole("heading", { name: /أهلًا/ })).toBeVisible();
        await go("/lectures");
        await expect(page.getByRole("heading", { name: /مكتبة الفيديو/ })).toBeVisible();
      });
      if (journey === 7) await step("Submit a quiz and verify progress", async () => {
        await go("/quizzes?quiz=rate-of-change");
        for (let question = 0; question < 10; question++) {
          await gate();
          await page.getByRole("group", { name: "الخيارات" }).getByRole("button").first().click();
          const saved = question === 9 ? observe("/api/progress/quiz-results", "POST") : null;
          await button("تحقّق من إجابتك").click();
          if (saved) expect((await saved).ok()).toBeTruthy();
          await button(question === 9 ? "اعرض النتيجة" : "السؤال التالي").click();
        }
        const progress = observe("/api/progress/overview");
        await go("/progress");
        expect((await (await progress).json()).metrics.quizAttempts).toBe(1);
      });
      if (journey === 8) await step("Reauthenticate after an expired session", async () => {
        await page.evaluate(token => sessionStorage.setItem("nipras.token", token), account.expiredToken);
        const rejected = observe("/api/auth/me");
        await page.reload();
        expect((await rejected).status()).toBe(401);
        await expect(page).toHaveURL(origin + "/login");
        await login(account.password, true);
      });

      await step("Sign out", async () => {
        const menu = page.locator(".app-menu-trigger");
        if (await menu.isVisible()) await menu.click();
        const accountMenu = button("قائمة الحساب");
        await accountMenu.scrollIntoViewIfNeeded();
        await delay(500);
        await accountMenu.press("ArrowUp");
        await expect(page.getByRole("menuitem", { name: "تسجيل الخروج" })).toBeFocused();
        page.once("dialog", dialog => dialog.accept());
        await page.keyboard.press("Enter");
        await expect.poll(() => page.evaluate(() => sessionStorage.getItem("nipras.token"))).toBeNull();
      });
      await send({ state: "passed", action: "Journey complete" });
    } catch (error) {
      await send({ state: stopped ? "stopped" : "failed", action: stopped ? "Stopped safely" : "Assertion or setup failed" }).catch(() => {});
      if (stopped) test.skip(true, "Demonstration stopped");
      throw error;
    } finally {
      await Promise.allSettled(pending);
      await info.attach("Browser console and errors", { body: JSON.stringify(errors, null, 2), contentType: "application/json" });
      await info.attach("Network failures and HTTP errors", { body: JSON.stringify(events, null, 2), contentType: "application/json" });
    }
  });
}
