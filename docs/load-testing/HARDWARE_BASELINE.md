# Hardware baseline

Measured on the development computer on 2026-12-11, Asia/Hebron.

| Item | Observation |
|---|---|
| CPU | Intel Core Ultra 7 165U, 12 physical cores, 14 logical processors |
| RAM | 31.43 GiB visible, 10.58 GiB available at inventory |
| GPU | Intel integrated graphics. Windows reports a 2 GiB adapter value. No NVIDIA GPU or NVIDIA SMI available. |
| Disk | 512 GB SK hynix SSD. C: had 113.3 GiB free at inventory. |
| OS | Windows 11 Pro, build 26300 |
| Runtime | Node 24.19.0, npm 11.17.0, Python 3.13.15 |
| Tools | k6 2.4.0, portable MongoDB 8.3.16, Playwright 1.65.1, Chrome 158.0.8127.108, psutil 7.2.2 |
| Existing services | Ollama already listened on loopback port 11434. Docker Desktop daemon was unavailable. Existing listeners and processes were left alone. |
| Python RAG | No configured FAISS pair, local embedding cache, or project Python virtual environment was found in this checkout. |

Host CPU is sampled across logical processors. Process CPU can exceed 100% because it is reported as a percentage of one logical core. MongoDB, k6, Express and the browser processes share host resources. The monitored baseline peaked at 50.2% host CPU and retained at least 10.07 GiB available RAM. The first headed run reached 84.2% host CPU and 7.59 GiB available RAM, so the visual suite stayed at four windows.
