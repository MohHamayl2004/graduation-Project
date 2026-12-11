"""Summarize the local follow-up audit without reading credentials or HTTP bodies."""

import argparse
from collections import Counter, defaultdict
from datetime import datetime
import json
from pathlib import Path
from statistics import mean, median

MIB = 1024 ** 2
ROUTES = ("account", "billing", "progress", "plans", "book", "book_write", "math", "videos")


def load_jsonl(path):
    with path.open(encoding="utf-8") as source:
        return [json.loads(line) for line in source if line.strip()]


def timestamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def metric(phase, name, key):
    return phase["metrics"].get(name, {}).get(key)


def phase_summary(phase):
    counts = {status: metric(phase, f"nipras_status_{status}", "count") or 0
              for status in (200, 429, "other")}
    route_p95 = {route: metric(phase, f"nipras_{route}_ms", "p(95)") for route in ROUTES}
    route_p95 = {route: round(value, 2) for route, value in route_p95.items() if value is not None}
    server = phase["server"]
    return {
        "label": phase["label"], "vus": phase["vus"], "wallSeconds": round(server["wallMs"] / 1000, 2),
        "responses": counts, "reqPerSecond": metric(phase, "http_reqs", "rate"),
        "unexpectedRate": (counts[429] + counts["other"]) / max(1, sum(counts.values())),
        "latencyMs": {key: metric(phase, "nipras_request_ms", key) for key in ("med", "p(95)", "p(99)")},
        "routeP95Ms": route_p95,
        "soakWindowLatency": {name.split(":")[-1].rstrip("}"): values
                              for name, values in phase["metrics"].items() if "{soak_window:" in name},
        "expressCorePct": server["cpuPercentOfOneCore"], "eventLoopP95Ms": server["eventLoopP95Ms"],
        "rssMiB": {kind: round(server[field] / MIB, 2) for kind, field in (
            ("initial", "initialRssBytes"), ("final", "finalRssBytes"), ("peak", "peakRssBytes"))},
        "mongo": server["mongo"], "exitCode": phase["exitCode"],
    }


def process_summary(samples):
    by_pid = defaultdict(list)
    for row in samples:
        for process in row["processes"]:
            by_pid[(process["pid"], process["name"])].append(process)
    return [
        {"pid": pid, "name": name, "samples": len(points),
         "meanCorePercent": round(mean(p["cpu_core_pct"] for p in points), 2),
         "peakCorePercent": max(p["cpu_core_pct"] for p in points),
         "peakRssMiB": round(max(p["rss"] for p in points) / MIB, 2)}
        for (pid, name), points in sorted(by_pid.items())
    ]


def trends(points):
    # Omit startup and the partly idle final interval from the one-minute comparison.
    steady = points[1:-1]
    if len(steady) < 10:
        raise ValueError("At least ten completed one-minute samples are required.")
    head, tail = steady[:5], steady[-5:]
    def memory_medians(samples):
        return {field: round(median(sample["memory"][field] for sample in samples) / MIB, 2)
                for field in ("rss", "heapUsed", "external", "arrayBuffers")}
    slow = Counter()
    for sample in points:
        for row in sample["mongo"].get("slowQueries", []):
            identity = row["_id"]
            # Exclude the ephemeral database name from comparison output.
            namespace = identity["namespace"].split(".", 1)[-1]
            slow[(namespace, identity["operation"], identity.get("plan"))] += row["count"]
    return {
        "samples": len(points), "firstFiveMedianMiB": memory_medians(head),
        "lastFiveMedianMiB": memory_medians(tail),
        "cpuCorePercent": {"mean": mean(p["cpuCorePercent"] for p in steady),
                           "peak": max(p["cpuCorePercent"] for p in steady)},
        "maxMinuteEventLoopP95Ms": max(p["eventLoopP95Ms"] for p in steady),
        "mongoConnections": {"first": points[0]["mongo"]["connections"]["current"],
                             "last": points[-1]["mongo"]["connections"]["current"],
                             "max": max(p["mongo"]["connections"]["current"] for p in points)},
        "slowQueries": [{"collection": key[0], "operation": key[1], "plan": key[2], "count": count}
                        for key, count in slow.most_common()]
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    parser.add_argument("--host", type=Path)
    parser.add_argument("--telemetry", type=Path)
    args = parser.parse_args()
    report = json.loads(args.report.read_text(encoding="utf-8"))
    phases = [phase for phase in report["phases"] if phase.get("metrics") and phase.get("server")]
    result = {"run": args.report.name, "snapshot": report.get("snapshot"),
              "phases": [phase_summary(phase) for phase in phases]}
    if args.host:
        host = load_jsonl(args.host)
        for summary, phase in zip(result["phases"], phases):
            if not phase.get("finishedAt"):
                continue
            start, end = map(timestamp, (phase["startedAt"], phase["finishedAt"]))
            samples = [row for row in host if start <= row["epoch"] <= end]
            if samples:
                summary["host"] = {
                    "meanCpuPct": round(mean(row["cpu_pct"] for row in samples), 2),
                    "peakCpuPct": max(row["cpu_pct"] for row in samples),
                    "minAvailableMiB": round(min(row["available"] for row in samples) / MIB, 2),
                    "processes": process_summary(samples),
                }
    if args.telemetry:
        result["intervals"] = trends(load_jsonl(args.telemetry))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
