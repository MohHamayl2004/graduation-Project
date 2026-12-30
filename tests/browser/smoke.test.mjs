import {defaults} from "../../shared/preferences.js";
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
  const prefs=structuredClone(defaults);
  await context.route("**/*", async (route) => {
    const endpoint=new URL(route.request().url());
    if(endpoint.origin===origin&&options.session){
      if(endpoint.pathname==="/api/settings"){
        if(route.request().method()==="PATCH")Object.assign(prefs,route.request().postDataJSON());
        return route.fulfill({json:{prefs,enabled:false}});
      }
      if(endpoint.pathname==="/api/settings/logout")return route.fulfill({json:{ok:true}});
      if(endpoint.pathname==="/api/settings/alerts")return route.fulfill({json:{items:[],unread:0}});
    }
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

test("teacher controls apply quality, intensity and defaults in Arabic", async () => {
  await journey("teacher-settings", {session:"student"}, async page => {
    await page.goto(origin + "/ai-tutor");
    const avatar = page.locator(".nipras-companion [data-character-viewport]");
    await avatar.locator("canvas").waitFor({timeout:10000});
    await page.getByRole("button",{name:"فتح قائمة المعلم",exact:true}).click();
    const panel = page.locator("#nipras-companion-menu");
    await panel.getByRole("link",{name:"الإعدادات",exact:true}).click();
    await page.locator("#ns-teacherAutoQuality button").click();
    await page.locator("#ns-teacherQuality select").selectOption("high");
    await page.locator("#ns-teacherIntensity input").press("Home");
    await page.locator("#ns-teacherNaturalIdle button").click();
    await page.getByText("تم الحفظ ✓").waitFor();
    await page.goto(origin+"/ai-tutor");
    await page.locator('.nipras-companion [data-quality="high"][data-status="ready"]').waitFor({timeout:12000});
    await page.goto(origin+"/settings?section=tutor");
    page.once("dialog",d=>d.accept());
    await page.getByRole("button",{name:"ضبط القسم",exact:true}).click();
    assert.equal(await page.locator("#ns-teacherQuality select").inputValue(),"balanced");
    assert.equal(await page.locator("#ns-teacherIntensity input").inputValue(),"0.8");
    assert.equal(await page.locator("#ns-teacherNaturalIdle button").getAttribute("aria-checked"),"true");
    assert.equal(await page.getByText("معاينة الحركات").count(),0);
  });
});

test("recorded Arabic narration activates the 3D teacher speech and stops on pause", async () => {
  await journey("teacher-lips", { session: "student" }, async (page) => {
    const avatar = page.waitForResponse(response => response.ok() && /\/nipras-teacher-[^/]+\.glb$/.test(new URL(response.url()).pathname));
    await page.goto(origin + "/lesson-slides");
    await avatar;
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

test("a microphone question plays one spoken reply without a command phrase", async () => {
  await journey("voice-reply", { session: "student" }, async (page) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext();
        const source = context.createOscillator();
        const destination = context.createMediaStreamDestination();
        source.connect(destination);
        source.start();
        await context.resume();
        return destination.stream;
      };
    });
    const question = "ما مشتقة س؟", answer = "مشتقة س هي واحد";
    const requests = [];
    await page.route("**/api/tutor/chats", route => route.fulfill({
      json: route.request().method() === "POST" ? { chat: { id: "first" } } : { chats: [] },
    }));
    let recordings = 0;
    await page.route("**/api/tutor/speech/transcribe", route => route.fulfill({
      json: { text: recordings++ ? "افتح السبورة" : question },
    }));
    await page.route("**/api/tutor/chats/first/messages", route => {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ contentType: "application/x-ndjson", body: JSON.stringify({ type: "done", answer }) + "\n" });
    });
    await page.route("**/api/tutor/speech", route => {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ contentType: "audio/mpeg", path: resolve("public/audio/lesson-1-1/01-title.mp3") });
    });
    await page.goto(origin + "/ai-tutor");
    const teacher = page.locator(".nipras-companion [data-status='ready']");
    await teacher.waitFor({ timeout: 8000 });
    await page.mouse.click(1, 1);
    const record = async () => {
      await page.keyboard.down("AltRight");
      await page.locator('.nipras-companion[data-companion-state="listening"]').waitFor({ timeout: 4000 });
      await page.waitForTimeout(500);
      await page.keyboard.up("AltRight");
    };
    await record();
    await page.locator('.nipras-companion[data-companion-state="speaking"] [data-speech="audio-amplitude"]').waitFor({ timeout: 6000 });
    await record();
    await page.locator(".teacher-board .is-writing").waitFor({ timeout: 5000 });
    assert.deepEqual(requests, [{ content: question }, { text: answer }]);
  });
});

test("whiteboard writes a spoken equation, reopens locally and closes", async () => {
  await journey("whiteboard", { session: "student" }, async page => {
    const answer = "نستخدم قاعدة القوة لحساب المشتقة\n$$f'(x)=2x$$\nالناتج هو ضعف المتغير.";
    const questions = [], spoken = [];
    await page.route("**/api/tutor/chats", route => route.fulfill({
      json: route.request().method() === "POST" ? { chat: { id: "board" } } : { chats: [] },
    }));
    await page.route("**/api/tutor/chats/board/messages", route => {
      questions.push(route.request().postDataJSON());
      return route.fulfill({ contentType: "application/x-ndjson", body: JSON.stringify({ type: "done", answer }) + "\n" });
    });
    await page.route("**/api/tutor/speech", route => {
      spoken.push(route.request().postDataJSON());
      return route.fulfill({ contentType: "audio/mpeg", path: resolve("public/audio/lesson-1-1/01-title.mp3") });
    });
    await page.goto(origin + "/ai-tutor");
    const send = async text => {
      await page.locator(".tutor-rich-input").fill(text);
      await page.getByRole("button", { name: "إرسال السؤال" }).click();
    };
    const board = page.locator(".teacher-board");
    const question = "اشرح المشتقة على السبورة";
    await send(question);
    await board.locator(".is-writing").waitFor({ timeout: 6000 });
    await page.locator('.nipras-companion[data-companion-state="speaking"]').waitFor({ timeout: 6000 });
    assert.equal(await board.locator(".katex").count(), 1);
    const words = await board.locator(".teacher-board-line").first().locator(".board-word").evaluateAll(
      nodes => nodes.map(node => node.getBoundingClientRect().x)
    );
    assert.ok(words[0] > words[1], "Arabic words must flow right to left");
    await board.getByRole("button", { name: "عرض الحل كاملاً" }).click();
    await board.locator(".is-writing").waitFor({ state: "detached" });
    await page.screenshot({ path: join(output, "board-desktop.png") });
    await page.keyboard.press("Escape");
    await board.waitFor({ state: "detached" });
    await send("open the whiteboard");
    await board.waitFor({ timeout: 3000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(output, "board-mobile.png") });
    await board.getByRole("button", { name: "إيقاف صوت المعلم" }).click({ timeout: 3000 });
    await board.getByRole("button", { name: "إعادة الشرح" }).waitFor({ timeout: 3000 });
    await board.getByRole("button", { name: "إغلاق السبورة" }).click();
    await page.locator('.nipras-companion[data-companion-state="ready"]').waitFor({ timeout: 3000 });
    assert.deepEqual(questions, [{ content: question }]);
    assert.deepEqual(spoken, [{ text: answer }]);
  });
});

test("a suggested plot stays closed until requested and respects text-only follow-ups", async () => {
  await journey("suggested-plot", { session: "student" }, async page => {
    const board = { kind: "comparison", lines: ["$f(x)=x^2$", "$f'(1)=2$", "$\\int_0^2 x^2 dx=8/3$"],
      a: 1, b: 0, c: 0, at: 1, from: 0, to: 2 };
    await page.route("**/api/tutor/chats", route => route.fulfill({
      json: route.request().method() === "POST" ? { chat: { id: "plot" } } : { chats: [] },
    }));
    let count = 0;
    await page.route("**/api/tutor/chats/plot/messages", route => route.fulfill({
      contentType: "application/x-ndjson",
      body: JSON.stringify({ type: "done", answer: ++count === 1 ? "المشتقة تقيس الميل" : "الجواب الثاني", board }) + "\n",
    }));
    await page.goto(origin + "/ai-tutor");
    const send = async text => {
      await page.locator(".tutor-rich-input").fill(text);
      await page.getByRole("button", { name: "إرسال السؤال" }).click();
    };
    await send("شو الفرق بين المشتقة والتكامل؟");
    await page.getByText("المشتقة تقيس الميل", { exact: true }).first().waitFor({ timeout: 5000 });
    assert.equal(await page.locator(".teacher-board").count(), 0);
    assert.equal(await page.getByText("الوحدة الأولى: التفاضل", { exact: true }).count(), 0);
    await send("افتح السبورة");
    assert.equal(count, 1);
    const plot = page.locator(".board-plot");
    await plot.waitFor({ timeout: 5000 });
    await page.getByRole("button", { name: "عرض الحل كاملاً" }).click();
    assert.match(await plot.innerText(), /2\.667/);
    assert.equal(await plot.locator(".plot-tangent circle").count(), 1);
    assert.equal(await plot.locator(".plot-area").count(), 1);
    assert.equal(await page.locator(".teacher-board .katex").count(), 3);
    await page.locator(".teacher-board").screenshot({ path: join(output, "board-plot.png") });
    await send("نص فقط");
    await page.getByText("الجواب الثاني", { exact: true }).first().waitFor({ timeout: 4000 });
    assert.equal(await plot.count(), 0);
  });
});

test("creative whiteboard teaches with local scenes and requests pictures only on click", async () => {
  await journey("creative-board", { session: "student" }, async page => {
    const boards = [
      { kind: "groups", icons: ["⭐"], quantities: [3, 4], lines: ["3 + 4 = 7"] },
      { kind: "fraction", quantities: [3, 8], lines: ["$\\frac{3}{8}$"] },
      { kind: "process", icons: ["🌊","☁","🌧"], labels: ["تبخر","تكاثف","هطول"], lines: [] },
      { kind: "illustration", icons: ["🌵","💧"], labels: ["الساق","الماء"], lines: [],
        scene: "Cactus in a desert with a cutaway showing water storage." },
    ];
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/api/tutor/chats", route => route.fulfill({
      json: route.request().method() === "POST" ? { chat: { id: "test" } } : { chats: [] },
    }));
    let requests = 0, index = 0;
    await page.route("**/api/tutor/chats/test/messages", route => route.fulfill({
      contentType: "application/x-ndjson",
      body: JSON.stringify({ type: "done", answer: "مثال", board: boards[index++], imageEnabled: true }) + "\n",
    }));
    await page.goto(origin + "/ai-tutor");
    const send = async text => {
      await page.locator(".tutor-rich-input").fill(text);
      await page.getByRole("button", { name: "إرسال السؤال" }).click();
    };
    await send("اشرح 3 + 4 على السبورة");
    await page.locator(".lesson-set").first().waitFor({ timeout: 5000 });
    assert.equal(await page.locator(".lesson-set small").count(), 7);
    await send("٣ من ٨");
    await page.locator(".lesson-fraction").waitFor({ timeout: 4000 });
    assert.equal(await page.locator(".lesson-fraction i").count(), 3);
    assert.equal(await page.locator(".lesson-fraction span").count(), 8);
    await send("دورة الماء");
    await page.getByText("هطول").waitFor({ timeout: 4000 });
    const fixture = await page.locator(".lesson-steps").screenshot();
    await page.route("**/api/tutor/chats/test/messages/*/image", route => {
      requests++;
      return route.fulfill({ contentType: "image/png", body: fixture });
    });
    await send("كيف يخزن الصبار الماء؟");
    const create = page.getByRole("button", { name: "إنشاء صورة توضيحية" });
    await create.waitFor({ timeout: 4000 });
    assert.equal(requests, 0);
    await create.click();
    await page.locator(".lesson-image img").waitFor({ timeout: 4000 });
    assert.equal(requests, 1);
  });
});

test("finish saves the full whiteboard below its question and reopens it after reload", async () => {
  await journey("save-board", { session: "student" }, async page => {
    const question = "احسب متوسط الأطوال على السبورة";
    const board = { kind: "steps", lines: ["$120 + 130 + 140 = 390$", "$390 \\div 3 = 130$", "متوسط الطول = 130 سم"] };
    const answer = "نجمع الأطوال ثم نقسمها على ثلاثة.";
    let saves = 0;
    const saved = { id: "saved", title: question, messages: [
      { id: "u", role: "user", content: question },
      { id: "a", role: "assistant", content: answer, boardSnapshot: true, board },
    ] };
    await page.route("**/api/tutor/chats", route => route.fulfill({
      json: route.request().method() === "POST" ? { chat: { id: "original" } } : { chats: saves ? [saved] : [] },
    }));
    await page.route("**/api/tutor/chats/original/messages", route => route.fulfill({
      contentType: "application/x-ndjson",
      body: [{ type: "meta", messageId: "answer" }, { type: "done", answer, board }].map(e => JSON.stringify(e)).join("\n") + "\n",
    }));
    await page.route("**/api/tutor/chats/original/messages/answer/board", route => {
      saves++;
      return route.fulfill({ json: { chatId: "saved" } });
    });
    await page.route("**/api/tutor/chats/saved", route => route.fulfill({ json: { chat: saved } }));
    await page.route("**/api/tutor/speech", route => route.fulfill({
      contentType: "audio/mpeg", path: resolve("public/audio/lesson-1-1/01-title.mp3"),
    }));
    await page.goto(origin + "/ai-tutor");
    await page.locator(".tutor-rich-input").fill(question);
    await page.getByRole("button", { name: "إرسال السؤال" }).click();
    await page.locator(".teacher-board .is-writing").waitFor({ timeout: 5000 });
    await page.locator(".board-finish").click({ timeout: 4000 });
    await page.waitForURL("**/ai-tutor?chat=saved", { timeout: 5000 });
    const copy = page.locator(".saved-board");
    await copy.waitFor({ timeout: 5000 });
    await page.reload();
    await copy.waitFor({ timeout: 5000 });
    assert.equal(await page.locator(".teacher-board").count(), 0);
    assert.equal(await copy.locator(".katex").count(), 2);
    assert.equal(await copy.locator(".teacher-board-line").count(), 3);
    assert.equal(await copy.locator(".board-word").last().evaluate(el => getComputedStyle(el).getPropertyValue("--ink").trim()), "100%");
    assert.equal(await page.locator(".tutor-user-message").innerText(), question);
    assert.ok((await page.locator(".tutor-user-message").boundingBox()).y < (await copy.boundingBox()).y);
    assert.equal(saves, 1);
    await page.locator(".chat-message-content").screenshot({ path: join(output, "board-saved.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await copy.screenshot({ path: join(output, "board-saved-mobile.png") });
    await page.screenshot({ path: join(output, "board-full-mobile.png") });
    assert.ok((await page.locator(".nipras-companion").boundingBox()).y +
      (await page.locator(".nipras-companion").boundingBox()).height <= (await copy.boundingBox()).y);
    assert.ok(await copy.locator(".teacher-board-paper").evaluate(el => el.scrollHeight <= el.clientHeight + 1));
    assert.ok((await copy.boundingBox()).width <= 390);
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
    const sidebar = page.locator("#app-sidebar");
    const settings = sidebar.getByRole("button", { name: "الإعدادات" });
    await settings.waitFor();
    await sidebar.hover();
    assert.equal(await sidebar.getByText("تسجيل الخروج").count(), 0);
    await page.getByRole("button", { name: "قائمة الحساب" }).click();
    assert.equal(await page.getByRole("menuitem", { name: "تسجيل الخروج" }).count(), 0);
    await page.keyboard.press("Escape");
    await settings.click();
    const logout = page.getByRole("button", { name: "تسجيل الخروج", exact: true });
    page.once("dialog", dialog => dialog.dismiss());
    await logout.click();
    assert.ok(await page.evaluate(() => sessionStorage.getItem("nipras.token")));
    page.once("dialog", dialog => dialog.accept());
    await logout.click();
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
