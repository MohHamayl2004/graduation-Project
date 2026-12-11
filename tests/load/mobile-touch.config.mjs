import { join } from "node:path";

const output = process.env.NIPRAS_TOUCH_OUTPUT;
export default {
  testDir: ".",
  testMatch: "mobile-touch.spec.mjs",
  workers: 3,
  fullyParallel: true,
  timeout: 90_000,
  outputDir: join(output, "student-results"),
  reporter: [
    ["list"],
    ["html", { outputFolder: join(output, "html"), open: "never" }],
    ["json", { outputFile: join(output, "results.json") }],
  ],
  use: {
    browserName: "chromium",
    serviceWorkers: "block",
    actionTimeout: 8_000,
    navigationTimeout: 12_000,
    launchOptions: {
      executablePath: process.env.CHROME_PATH || undefined,
      args: ["--enable-unsafe-swiftshader"],
    },
    screenshot: "on",
    trace: "on",
    video: "on",
  },
};
