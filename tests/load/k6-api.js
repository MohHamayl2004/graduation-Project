import http from "k6/http";
import { check, sleep } from "k6";
import execution from "k6/execution";
import { Counter, Trend } from "k6/metrics";

const fixture = JSON.parse(open(__ENV.NIPRAS_LOAD_INPUT));
const { origin, profile, subjects, vus, iterations, seconds, mix, label } = fixture;
if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin) || vus < 1 || vus > (profile === "mixed" ? 250 : 100) ||
    (seconds ? seconds < 1 || seconds > (label === "soak" && vus <= 100 ? 3600 : label === "confirmation" ? 600 : 240) : iterations < 1 || iterations > 100)) {
  throw new Error("Only bounded, disposable loopback fixtures are supported");
}

const latency = new Trend("nipras_request_ms", true);
const statuses = new Counter("nipras_statuses");
const tutorFirstByte = new Trend("nipras_tutor_first_byte_ms", true);
const operationNames = ["login", "account", "billing", "progress", "plans", "book", "book_write", "math", "videos", "tutor_stream"];
const operationMetrics = Object.fromEntries(operationNames.map((name) => [name, new Trend(`nipras_${name}_ms`, true)]));
const accepted = [200, 429];
const statusMetrics = Object.fromEntries([200, 429, "other"].map((code) => [code, new Counter(`nipras_status_${code}`)]));
const statusLatency = Object.fromEntries([200, 429, "other"].map((code) => [code, new Trend(`nipras_status_${code}_ms`, true)]));
http.setResponseCallback(http.expectedStatuses(...(profile === "login" ? accepted : [200])));
const windowSeconds = 300;
const windows = seconds > 240 && label === "soak"
  ? Object.fromEntries(Array.from({ length: Math.ceil(seconds / windowSeconds) },
    (_, i) => [`nipras_request_ms{soak_window:${i + 1}}`, ["p(95)<4000"]]))
  : {};

export const options = {
  scenarios: { fixture: seconds ? { executor: "constant-vus", vus, duration: `${seconds}s`, gracefulStop: "2s" } :
    { executor: "per-vu-iterations", vus, iterations: iterations / vus, maxDuration: "25s", gracefulStop: "1s" } },
  thresholds: {
    ...windows,
    checks: [{ threshold: "rate>0.99", abortOnFail: true, delayAbortEval: "1s" }],
    nipras_request_ms: [{ threshold: "p(95)<4000", abortOnFail: true, delayAbortEval: "3s" }]
  },
  summaryTrendStats: ["min", "avg", "med", "p(90)", "p(95)", "p(99)", "max", "count"],
  discardResponseBodies: false,
  maxRedirects: 0
};

function jsonBody(response) {
  try { return response.json(); } catch { return {}; }
}

function call(name, method, path, { token, data, verify = () => true } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (data) headers["Content-Type"] = "application/json";
  const response = http.request(method, `${origin}${path}`, data && JSON.stringify(data), {
    headers, timeout: "8s", tags: { name }
  });
  if (seconds > 240 && label === "soak") {
    const window = Math.min(Math.ceil(seconds / windowSeconds), 1 + Math.floor(execution.instance.currentTestRunDuration / (windowSeconds * 1000)));
    latency.add(response.timings.duration, { soak_window: String(window) });
  } else {
    latency.add(response.timings.duration);
  }
  if (name === "tutor_stream") tutorFirstByte.add(response.timings.waiting);
  operationMetrics[name].add(response.timings.duration);
  const code = accepted.includes(response.status) ? response.status : "other";
  statusMetrics[code].add(1);
  statusLatency[code].add(response.timings.duration);
  statuses.add(1);
  check(response, { [`${name} responds correctly`]: verify });
}

export default function () {
  const subject = subjects[execution.vu.idInTest - 1];
  if (!subject) throw new Error("The fixture must provide one synthetic subject per VU");
  if (profile === "login") {
    if (label === "gradual") sleep((execution.vu.idInTest - 1) * .15);
    call("login", "POST", "/api/auth/login", {
      data: { email: subject.email, password: subject.password },
      verify: (res) => (res.status === 200 && typeof jsonBody(res).token === "string" && jsonBody(res).user?._id === subject.userId) ||
        (res.status === 429 && jsonBody(res).code === "AUTH_RATE_LIMITED" && Number(res.headers["Retry-After"]) > 0)
    });
    return;
  }

  const { token } = subject;
  if (profile === "tutor") {
    call("tutor_stream", "POST", `/api/tutor/chats/${subject.chatId}/messages`, {
      token, data: { content: "ما مفهوم المشتقة؟" },
      verify: (res) => res.status === 200 && res.headers["Content-Type"]?.includes("application/x-ndjson") &&
        res.body.includes('"type":"done"') && !res.body.includes('"type":"error"')
    });
    sleep(.1);
    return;
  }
  const get = (name, path, shape) => call(name, "GET", path, { token, verify: (res) => res.status === 200 && shape(jsonBody(res)) });
  get("account", "/api/auth/me", ({ user }) => user?._id === subject.userId);
  get("billing", "/api/billing", ({ plans }) => Array.isArray(plans));
  get("progress", "/api/progress/overview", ({ periodDays }) => Number.isInteger(periodDays));
  if (mix === "light") { sleep(2); return; }
  get("plans", "/api/study-plan/plans", ({ plans }) => Array.isArray(plans));
  get("book", "/api/lesson-books/1-1/progress", ({ progress }) => progress === null || progress?.owner === subject.userId);
  const page = 1 + execution.vu.iterationInScenario % 3;
  call("book_write", "PUT", "/api/lesson-books/1-1/progress", {
    token, data: { page }, verify: (res) => res.status === 200 && jsonBody(res).progress?.lastPage === page
  });
  get("math", "/api/math-unit/lessons", ({ lessons }) => Array.isArray(lessons));
  get("videos", "/api/lesson-videos", ({ videos }) => Array.isArray(videos));
  if (mix === "heavy") {
    call("tutor_stream", "POST", `/api/tutor/chats/${subject.chatId}/messages`, {
      token, data: { content: "Synthetic study question" }, verify: (res) => res.status === 200 && res.body.includes('"type":"done"')
    });
  }
  sleep(mix === "heavy" ? .35 : .75);
}

export function handleSummary(data) {
  return { [__ENV.NIPRAS_LOAD_SUMMARY]: JSON.stringify(data) };
}
