import argparse
import json
import pathlib
import subprocess
import time

import psutil

parser = argparse.ArgumentParser()
parser.add_argument('output', type=pathlib.Path)
parser.add_argument('command', nargs=argparse.REMAINDER)
args = parser.parse_args()
targets = {}
cpu_streak = 0

def counters(values):
    return values._asdict() if values else {}

with args.output.open('w', encoding='utf8') as output:
    runner = psutil.Popen(args.command)
    psutil.cpu_percent()
    try:
        while runner.poll() is None:
            time.sleep(1)
            cpu = psutil.cpu_percent()
            memory = psutil.virtual_memory()
            try:
                processes = [runner, *runner.children(recursive=True)]
            except psutil.NoSuchProcess:
                break
            sample = []
            for process in processes:
                try:
                    if process.pid not in targets:
                        process.cpu_percent()
                        targets[process.pid] = process
                    proc = targets[process.pid]
                    sample.append(dict(pid=proc.pid, name=proc.name(), cpu_core_pct=proc.cpu_percent(), rss=proc.memory_info().rss))
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    pass
            cpu_streak = cpu_streak + 1 if cpu >= 90 else 0
            reason = 'host RAM below 3 GiB' if memory.available < 3 * 1024**3 else 'host CPU at least 90% for 5 seconds' if cpu_streak >= 5 else None
            output.write(json.dumps(dict(epoch=time.time(), cpu_pct=cpu, available=memory.available,
                                         disk=counters(psutil.disk_io_counters()), network=counters(psutil.net_io_counters()),
                                         processes=sample, abort=reason)) + '\n')
            output.flush()
            if reason:
                print(reason, flush=True)
                for process in reversed(processes):
                    try:
                        process.terminate()
                    except psutil.NoSuchProcess:
                        pass
                raise SystemExit(2)
        raise SystemExit(runner.wait())
    finally:
        if runner.poll() is None:
            runner.terminate()
