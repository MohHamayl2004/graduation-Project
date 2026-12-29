import { loadEnv, defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "NIPRAS_");
  const target = env.NIPRAS_API_PROXY_TARGET || "http://127.0.0.1:5000";
  const proxy = { "/api/voice/live": {target, ws:true, changeOrigin:true}, "/api": { target, changeOrigin: true }, "/uploads": { target, changeOrigin: true } };
  return {
    // GitHub Pages serves the site under /graduation-Project/; the
    // workflow sets NIPRAS_BASE_PATH. Local development stays at /.
    base: env.NIPRAS_BASE_PATH || "/",
    plugins: [react()],
    // Both lazy-loaded lesson and tutor routes use the math editor.
    optimizeDeps: { entries: ["index.html"], include: ["mathlive", "page-flip"] },
    server: {
      fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/backend/data/rateExam.json","**/backend/data/mathBank.json","**/scripts/import_math_pdf.py","**/backend/data/mathAnswers.json", "**/output/pdf/**", "**/.local/**"] },
      host: "127.0.0.1", proxy,
      watch: { ignored: ["**/.agents/**", "**/.local/**", "**/.worktrees/**", "**/graphify-out/**", "**/.tmp*/**", "**/.codex/**"] }
    },
    preview: { host: "127.0.0.1", proxy }
  };
});
