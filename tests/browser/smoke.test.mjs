import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import axe from "axe-core";
import { preview } from "vite";
import { chromium } from "playwright";

const output = resolve(process.env.NIPRAS_BROWSER_ARTIFACTS || ".local/browser");
const buildDir = resolve(process.env.NIPRAS_BROWSER_BUILD || ".local/quality-build");
const fixtures = {
  student: { id: "browser-fixture", fullName: "طالب تجريبي", role: "student", city: "القدس" },
  admin: { id: "browser-admin", fullName: "مشرف تجريبي", role: "admin" },
  expired: { id: "browser-fixture", name: "طالب تجريبي", role: "student", city: "القدس", createdAt: "2020-01-01T00:00:00Z" }
};
let server;
let browser;
let origin;

before(async () => {
  await mkdir(output, { recursive: true });
  server = await preview({
    configFile: false,
    build: { outDir: buildDir },
    preview: { host: "127.0.0.1", port: 0 }
  });
  origin = "http://127.0.0.1:" + server.httpServer.address().port;
  const executablePath = process.env.CHROME_PATH;
  browser = await chromium.launch({ executablePath, args: ["--enable-unsafe-swiftshader"] });
});

after(async () => {
  await browser?.close();
  if (server) await new Promise((done) => server.httpServer.close(done));
});

async function journey(name, options, run) {
  const context = await browser.newContext({ viewport: options.viewport });
  const messages = [];
  const pageErrors = [];
  await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
  if (options.session) {
    await context.addInitScript(() => {
      sessionStorage.setItem("nipras.token", "local-browser-fixture");
      localStorage.setItem("nipras-lesson-avatar", "off");
    });
  }
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/config.js") return route.fulfill({ contentType: "text/javascript", body: "window.NIPRAS_CONFIG = {};" });
    if (url.pathname === "/api/auth/me") {
      const user = fixtures[options.session];
      return user ? route.fulfill({ json: { user } }) : route.fulfill({ status: 401, json: { code: "TOKEN_INVALID" } });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 503, json: { code: "UNAVAILABLE_IN_FIXTURE" } });
    return route.continue();
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") messages.push({ type: "console", text: message.text() });
  });
  page.on("requestfailed", (request) => messages.push({ type: "request", url: request.url(), error: request.failure()?.errorText }));
  page.on("response", (response) => {
    if (response.status() >= 400) messages.push({ type: "response", url: response.url(), status: response.status() });
  });

  let failed = false;
  try {
    await run(page);
    assert.deepEqual(pageErrors, []);
  } catch (error) {
    failed = true;
    await page.screenshot({ path: join(output, name + ".png"), timeout: 5000 }).catch(() => {});
    throw error;
  } finally {
    await writeFile(join(output, name + ".json"), JSON.stringify({ pageErrors, messages }, null, 2));
    await context.tracing.stop(failed ? { path: join(output, name + ".zip") } : undefined);
    await context.close();
  }
}

for (const [name, viewport] of Object.entries({
  desktop: { width: 1440, height: 1000 },
  tablet: { width: 768, height: 1024 },
  phone: { width: 390, height: 844 }
})) {
  test("public pages render in Arabic RTL on " + name, async () => {
    await journey(name, { viewport }, async (page) => {
      for (const path of ["/", "/login", "/signup"]) {
        await page.goto(origin + path);
        await page.getByRole("heading").first().waitFor({ timeout: 8000 });
        assert.equal(await page.locator("html").getAttribute("lang"), "ar");
        assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), path + " overflows " + name);
        if (name === "phone") {
          await page.addScriptTag({ content: axe.source });
          const violations = await page.evaluate(async () => {
            const report = await globalThis.axe.run();
            return report.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }));
          });
          assert.deepEqual(violations, [], "Accessibility violations on " + path);
        }
        if (path === "/") {
          const timing = await page.evaluate(() => {
            const navigation = performance.getEntriesByType("navigation")[0];
            const scripts = performance.getEntriesByType("resource").filter((entry) => new URL(entry.name).pathname.endsWith(".js"));
            return {
              domContentLoadedMs: navigation.domContentLoadedEventEnd,
              loadMs: navigation.loadEventEnd,
              javascriptEncodedBytes: scripts.reduce((bytes, entry) => bytes + entry.encodedBodySize, 0)
            };
          });
          await writeFile(join(output, name + "-landing.json"), JSON.stringify(timing, null, 2));
        }
      }
    });
  });
}

for (const [name, session, expected] of [
  ["anonymous", undefined, "/login"],
  ["expired-token", "unknown", "/login"],
  ["expired-subscription", "expired", "/subscription"]
]) {
  test(name + " is redirected from a private lesson", async () => {
    await journey(name, { session }, async (page) => {
      await page.goto(origin + "/interactive/demo");
      await page.waitForURL(origin + expected, { timeout: 8000 });
    });
  });
}

test("recorded Arabic narration activates the 3D teacher speech and stops on pause", async () => {
  await journey("teacher-lips", { session: "student" }, async (page) => {
    await page.goto(origin + "/lesson-slides");
    const teacher = page.locator(".nipras-companion .teacher-avatar [data-status='ready']");
    await teacher.waitFor({ timeout: 8000 });
    await page.getByRole("button", { name: "تشغيل", exact: true }).click();
    assert.equal(await teacher.locator("canvas").count(), 1);
    const speaking = page.locator(".nipras-companion [data-speech='audio-amplitude']");
    await speaking.waitFor({ timeout: 8000 });
    await teacher.screenshot({ path: join(output, "teacher-speaking.png") });
    await page.getByRole("button", { name: "إيقاف", exact: true }).click();
    await page.locator(".nipras-companion [data-speech='idle']").waitFor({ timeout: 4000 });
  });
});

test("the lesson surfaces an unavailable YouTube script", async () => {
  await journey("youtube-unavailable", { session: "student" }, async (page) => {
    await page.goto(origin + "/interactive/demo");
    await page.getByRole("heading", { name: /قواعد الاشتقاق/ }).waitFor({ timeout: 8000 });
    await page.getByText(/ما قدرنا نشغّل الفيديو/).waitFor({ timeout: 5000 });
  });
});



test("student pages remain usable when the API is unavailable", async () => {
  await journey("student-routes", { session: "student" }, async (page) => {
    for (const [path, expected] of [
      ["/dashboard", /أهلًا/],
      ["/analysis", /المواد المحفوظة/],
      ["/lectures", /مكتبة الفيديو/],
      ["/lesson/1-1", /متوسط التغير/],
      ["/math-unit", /تعلّم، استكشف/],
      ["/study-plan", /الخطة الدراسية/],
      ["/progress", /متابعة التقدم/],
      ["/quizzes", /الاختبارات/],
      ["/book/physics", /فيزياء|الفيزياء/],
      ["/subscription", /اشتراكي/]
    ]) {
      await page.goto(origin + path);
      await page.getByRole("heading", { name: expected }).first().waitFor({ timeout: 8000 });
      assert.equal(new URL(page.url()).pathname, path);
    }
  });
});

test("admin pages render for admins and redirect students", async () => {
  await journey("admin-routes", { session: "admin" }, async (page) => {
    await page.goto(origin + "/");
    await page.waitForURL(origin + "/admin", { timeout: 8000 });
    await page.getByRole("heading", { name: "دراسات الاشتراكات" }).waitFor({ timeout: 8000 });
    await page.goto(origin + "/admin/coupons");
    await page.getByRole("heading", { name: "كوبونات الخصم" }).waitFor({ timeout: 8000 });
  });
  await journey("student-admin-guard", { session: "student" }, async (page) => {
    await page.goto(origin + "/admin");
    await page.waitForURL(origin + "/dashboard", { timeout: 8000 });
  });
});

test("one click opens the account menu from the collapsed desktop sidebar", async () => {
  await journey("account-menu", { session: "student", viewport: { width: 1440, height: 1000 } }, async (page) => {
    await page.goto(origin + "/dashboard");
    await page.locator('#app-sidebar[data-collapsed="true"]').waitFor({ timeout: 8000 });
    await page.getByRole("button", { name: "قائمة الحساب" }).click();
    await page.getByRole("menuitem", { name: "تسجيل الخروج" }).click({ timeout: 5000 });
    await page.waitForURL((url) => ["/", "/login"].includes(url.pathname), { timeout: 5000 });
    assert.equal(await page.evaluate(() => sessionStorage.getItem("nipras.token")), null);
  });
});

test("a hosted video pauses at a checkpoint and clears its answers on route changes", async () => {
  await journey("hosted-video", { session: "student" }, async (page) => {
    await page.goto(origin + "/interactive/1-1-stickman");
    const video = page.locator("video");
    const seek = async () => {
      await page.waitForFunction(() => document.querySelector("video")?.readyState >= 1);
      await video.evaluate((element) => { element.currentTime = 77; });
      await page.locator(".lq-choice").first().waitFor({ timeout: 5000 });
    };
    await page.getByRole("button", { name: "ملء الشاشة", exact: true }).click();
    const exitFullscreen = page.getByRole("button", { name: "خروج من ملء الشاشة" });
    await exitFullscreen.waitFor({ timeout: 5000 });
    await seek();
    assert.equal(await video.evaluate((element) => element.paused), true);
    await page.locator(".lq-choice").first().click();
    await page.locator(".lq-go").waitFor({ timeout: 5000 });
    assert.equal(await video.evaluate((element) => element.paused), true);
    await page.locator(".lq-go").click();
    await page.locator(".lq-choice").first().waitFor({ state: "hidden", timeout: 5000 });
    await exitFullscreen.click();

    async function navigate(path) {
      await page.evaluate((destination) => {
        history.pushState({}, "", destination);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }, path);
    }

    await navigate("/interactive/demo");
    await page.getByRole("heading", { name: /قواعد الاشتقاق/ }).waitFor({ timeout: 5000 });
    await navigate("/interactive/1-1-stickman");
    await seek();
    assert.equal(await page.locator(".lq-choice").first().isEnabled(), true);
  });
});
