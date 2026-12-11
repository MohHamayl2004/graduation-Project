import { join } from "node:path";
import { pathToFileURL } from "node:url";

const { test, expect } = await import(pathToFileURL(join(process.env.NIPRAS_VISUAL_TOOLS, "node_modules/@playwright/test/index.mjs")).href);
const { accounts, choices, origin } = JSON.parse(process.env.NIPRAS_TOUCH_INPUT);
if (new Set(accounts.map(account => account.userId)).size !== choices.length) {
  throw new Error("Each browser journey must have its own synthetic account.");
}

test.describe.configure({ mode: "parallel" });

for (const [index, viewport] of choices.entries()) {
  const account = accounts[index];
  test.describe(`Student ${index + 1} · ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

    test("send with the teacher hidden and shown, then persist quiz progress", async ({ page, context }, info) => {
      const errors = [];
      const timings = {};
      page.on("pageerror", error => errors.push(error.message));
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === "/config.js") {
          return route.fulfill({ contentType: "application/javascript", body: "window.NIPRAS_CONFIG = {};" });
        }
        return route.continue();
      });
      await context.addInitScript(() => {
        if (!sessionStorage.getItem("nipras.touch-fixture")) {
          localStorage.setItem("nipras.companion.settings.v1", JSON.stringify({ voice: false, microphone: false }));
          sessionStorage.setItem("nipras.touch-fixture", "initialized");
        }
        window.__testTutorTouches = [];
        document.addEventListener("pointerdown", event => {
          if (event.target.closest?.(".tutor-composer-send")) {
            window.__testTutorTouches.push({ type: event.pointerType, trusted: event.isTrusted });
          }
        }, true);
      });
      const button = name => page.getByRole("button", { name, exact: true });
      const menu = button("فتح قائمة المعلم");
      const hide = button("إخفاء المعلم");
      const restore = button("إظهار المعلم");
      const tutorMessages = page.locator("#tutor-chat-messages");
      const goto = path => page.goto(origin + path, { waitUntil: "domcontentloaded" });
      const observe = (pathname, method = "GET") => {
        const response = page.waitForResponse(res =>
          new URL(res.url()).origin === origin &&
          pathname.test(new URL(res.url()).pathname) &&
          res.request().method() === method);
        response.catch(() => {});
        return response;
      };
      const progress = async () => {
        const loaded = observe(/^\/api\/progress\/overview$/);
        await goto("/progress");
        await expect(page.getByRole("heading", { name: /متابعة التقدم/ })).toBeVisible();
        const response = await loaded;
        expect(response.ok()).toBeTruthy();
        return (await response.json()).metrics;
      };

      async function touchSend(state, prompt) {
        const editor = page.getByRole("textbox", { name: "سؤالك للمعلّم الذكي" });
        const send = button("إرسال السؤال");
        await editor.tap();
        await editor.fill(prompt);
        await expect(send).toBeEnabled();
        const geometry = await send.evaluate(element => {
          const shape = box => ({ left: box.left, top: box.top, right: box.right, bottom: box.bottom });
          const rect = element.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          const teacher = [...document.querySelectorAll(".nipras-companion, .nipras-companion-restore")]
            .find(node => node.getBoundingClientRect().height > 0);
          const composer = element.closest(".chat-composer");
          return {
            send: shape(rect),
            companion: teacher ? shape(teacher.getBoundingClientRect()) : null,
            composer: shape(composer.getBoundingClientRect()),
            hit: hit?.closest("button")?.getAttribute("aria-label"),
            hitIsSend: element.contains(hit),
          };
        });
        await info.attach(`${state}-hit-target`, { body: JSON.stringify(geometry, null, 2), contentType: "application/json" });
        await info.attach(`${state}-before-tap`, { body: await page.screenshot(), contentType: "image/png" });
        const touchesBefore = await page.evaluate(() => window.__testTutorTouches.length);
        const request = observe(/^\/api\/tutor\/chats\/[^/]+\/messages$/, "POST");
        const started = performance.now();
        await send.tap({ timeout: 5000 });
        const reply = await request;
        expect(reply.ok()).toBeTruthy();
        expect((await reply.text()).split("\n").filter(Boolean).map(JSON.parse).some(event => event.type === "done")).toBeTruthy();
        timings[`${state}TapToCompleteMs`] = Math.round(performance.now() - started);
        await expect.poll(() => page.evaluate(() => window.__testTutorTouches.slice(-1)[0])).toEqual({ type: "touch", trusted: true });
        expect(await page.evaluate(() => window.__testTutorTouches.length)).toBe(touchesBefore + 1);
        expect(geometry.hitIsSend).toBeTruthy();
        expect(geometry.companion?.bottom).toBeLessThanOrEqual(geometry.composer.top);
        await expect(tutorMessages).toContainText(prompt.split("\n")[0]);
        await expect(tutorMessages).toContainText("Synthetic tutor response.");
      }

      try {
        await test.step("Sign in with an independent student account", async () => {
          await goto("/login");
          await page.locator("#email").fill(account.email);
          await page.locator("#password").fill(account.password);
          const signedIn = observe(/^\/api\/auth\/login$/, "POST");
          const started = performance.now();
          await page.locator("form button[type=submit]").tap();
          const response = await signedIn;
          expect(response.status()).toBe(200);
          expect((await response.json()).user._id).toBe(account.userId);
          await expect(page).toHaveURL(origin + "/dashboard");
          await expect(page.getByRole("heading", { name: /أهلًا/ })).toBeVisible();
          timings.loginToDashboardMs = Math.round(performance.now() - started);
        });
        await test.step("Confirm no quiz progress before this account submits", async () => {
          expect((await progress()).quizAttempts).toBe(0);
        });
        await goto("/ai-tutor");
        const hiddenPrompt = "كيف أحسب مشتقة الدالة الخطية؟";
        const shownPrompt = "أريد مثالاً على معدل التغير.\nكيف أتأكد من صحة الحل؟";
        const visible = async () => {
          await page.evaluate(() => localStorage.setItem("nipras.companion.position.v1", JSON.stringify({ x: 8, y: 10_000 })));
          await page.reload({ waitUntil: "domcontentloaded" });
          await expect(menu).toBeVisible();
          if (viewport.width !== 320) await expect(tutorMessages).toContainText(hiddenPrompt);
          await touchSend("visible", shownPrompt);
        };
        const hidden = async () => {
          await menu.tap();
          await hide.tap();
          await expect(restore).toBeVisible();
          await touchSend("hidden", hiddenPrompt);
          await restore.tap();
          await expect(menu).toBeVisible();
        };
        const states = [["hidden teacher leaves Send reachable and can be restored", hidden],
          ["visible teacher clears a multiline composer from a saved bottom position", visible]];
        if (viewport.width === 320) states.reverse();
        for (const [name, action] of states) await test.step(name, action);

        if (viewport.width === 390) await test.step("Keep the composer clear during viewport shrink", async () => {
          await page.setViewportSize({ width: 390, height: 620 });
          await expect.poll(() => page.locator(".nipras-companion").evaluate(teacher => {
            const composer = document.querySelector(".chat-composer");
            return composer.getBoundingClientRect().top - teacher.getBoundingClientRect().bottom;
          })).toBeGreaterThanOrEqual(0);
          await info.attach("reduced-viewport", { body: await page.screenshot(), contentType: "image/png" });
          await page.setViewportSize(viewport);
        });

        await test.step("Reload and confirm both messages persisted", async () => {
          const history = observe(/^\/api\/tutor\/chats$/);
          await page.reload({ waitUntil: "domcontentloaded" });
          const response = await history;
          expect((await response.json()).chats).toHaveLength(1);
          await expect(tutorMessages).toContainText(hiddenPrompt);
          await expect(tutorMessages).toContainText(shownPrompt.split("\n")[0]);
          await expect(tutorMessages.getByText("Synthetic tutor response.", { exact: true })).toHaveCount(2);
        });

        await test.step("Complete one quiz and confirm progress after two page loads", async () => {
          await menu.tap();
          await hide.tap();
          await goto("/quizzes?quiz=rate-of-change");
          for (let question = 0; question < 10; question++) {
            await page.getByRole("group", { name: "الخيارات" }).getByRole("button").first().tap();
            const saved = question === 9 ? observe(/^\/api\/progress\/quiz-results$/, "POST") : null;
            await button("تحقّق من إجابتك").tap();
            if (saved) expect((await saved).ok()).toBeTruthy();
            await button(question === 9 ? "اعرض النتيجة" : "السؤال التالي").tap();
          }
          expect((await progress()).quizAttempts).toBe(1);
          expect((await progress()).quizAttempts).toBe(1);
        });
        expect(errors).toEqual([]);
      } finally {
        await info.attach("timings", { body: JSON.stringify(timings, null, 2), contentType: "application/json" });
        await info.attach("page-errors", { body: JSON.stringify(errors, null, 2), contentType: "application/json" });
      }
    });
  });
}
