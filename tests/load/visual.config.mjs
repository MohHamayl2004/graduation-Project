const count = Number(process.env.NIPRAS_VISUAL_STUDENTS || 4);
const slowMo = Number(process.env.NIPRAS_VISUAL_SLOWMO || 160);
if (!Number.isInteger(slowMo) || slowMo < 0 || slowMo > 1000) throw Error("slowMo must be between 0 and 1000 ms.");
export default {
  testDir: ".",
  testMatch: "visual.spec.mjs",
  fullyParallel: true,
  workers: count,
  timeout: 180000,
  outputDir: process.env.NIPRAS_VISUAL_OUTPUT + "/student-results",
  reporter: [["list"], ["html", { outputFolder: process.env.NIPRAS_VISUAL_OUTPUT + "/html", open: "never" }]],
  use: {
    browserName: "chromium", headless: false, viewport: null,
    launchOptions: { executablePath: process.env.CHROME_PATH, slowMo, args: ["--enable-unsafe-swiftshader"] },
    video: { mode: "on", size: { width: 640, height: 360 } },
    trace: "on", screenshot: "on", actionTimeout: 12000, navigationTimeout: 12000
  }
};
