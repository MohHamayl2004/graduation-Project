"""Cut one recorded narration of a whiteboard lesson into sections, with a time for every beat.

    python scripts/boards/align.py <recording.mp3> <words.json> <board file> <export>

The recording reads every `say` of the lesson in order. words.json is [[word, start, end], ...]
from any speech recogniser (faster-whisper with word_timestamps). Writes
public/audio/board-<code>/<step>.mp3 and <board file>.timings.json: `starts` is when each beat
is said, `writes` when the voice begins the words each piece of writing waits for (`at`) and
`text` a fingerprint of the words. Needs ffmpeg on PATH.
"""
import difflib
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NUMBERS = {"0": "صفر", "1": "واحد", "2": "اثنين", "3": "ثلاثه", "4": "اربعه", "5": "خمسه", "6": "سته", "7": "سبعه", "8": "ثمانيه", "9": "تسعه", "10": "عشره"}


def plain(word):
    word = re.sub(r"[^\w]|[\u064b-\u0652_]", "", word)
    word = NUMBERS.get(word, word)
    return re.sub("[أإآ]", "ا", word).replace("ة", "ه").replace("ى", "ي").replace("تلات", "ثلاث")


def silences(recording):
    log = subprocess.run(["ffmpeg", "-hide_banner", "-i", recording, "-af", "silencedetect=noise=-36dB:d=0.06", "-f", "null", "-"],
                         capture_output=True, encoding="utf-8", errors="replace").stderr
    return [(float(a), float(b)) for a, b in re.findall(r"silence_start: ([\d.-]+).*?silence_end: ([\d.]+)", log, re.S)]


def main(recording, words_file, board_file, export):
    out = subprocess.run(["node", "-e", f"import('./{board_file}').then(m => process.stdout.write(JSON.stringify(m.{export})))"], cwd=ROOT, capture_output=True, check=True)
    board = json.loads(out.stdout.decode("utf-8"))
    heard = [(plain(w), a, b) for w, a, b in json.loads(Path(words_file).read_text("utf-8")) if plain(w)]
    said, marks, cues = [], [], []  # every written word; the word each beat, and each piece of writing, starts at
    for step in board["steps"]:
        for i, beat in enumerate(step["beats"]):
            words = [plain(w) for w in beat["say"].split()]
            marks.append((step["id"], i, "start", len(said)))
            k = -1
            for piece in beat.get("write", []):  # each cue is looked for after the one before it
                cue = [plain(w) for w in piece["at"].split()]
                k = next((j for j in range(k + 1, len(words)) if words[j:j + len(cue)] == cue), None)
                assert k is not None, (step["id"], i, piece["at"])
                cues.append((step["id"], i, len(said) + k))
            said += words
    match, exact = {}, 0
    for tag, a0, a1, b0, b1 in difflib.SequenceMatcher(None, said, [w for w, *_ in heard], autojunk=False).get_opcodes():
        for k in range(a0, a1):
            if tag != "delete":
                match[k] = b0 + (k - a0) * (b1 - b0) // (a1 - a0)
            exact += tag == "equal"
    gaps = silences(recording)

    def time_of(word):
        """The end of the pause just before this word: that is where the voice starts it."""
        if word == 0:
            return 0.0
        k = next(k for k in range(word, len(said)) if k in match)
        about = heard[match[k]][1] - 0.3 * (k - word)
        earliest = heard[max(0, match[k] - 1)][1] + 0.1  # after the word before began, before this one ends
        latest = heard[match[k]][2]
        near = [(min(b - a, 1.0) - abs(b - about) * 0.5, b) for a, b in gaps if earliest < b < latest + 0.1]
        if not near:
            print(f"  no pause near {about:.1f}s, word {word} ({said[word]})")
            return about
        return max(0.0, max(near)[1] - 0.05)

    def heard_at(word):
        k = next(k for k in range(word, len(said)) if k in match)
        return heard[match[k]][1] - 0.3 * (k - word) - 0.1

    times = {(s, i, kind): time_of(w) for s, i, kind, w in marks}
    total = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", recording], capture_output=True, check=True).stdout)
    folder = ROOT / "public" / "audio" / f"board-{board['code']}"
    folder.mkdir(parents=True, exist_ok=True)
    timings, steps = {}, board["steps"]
    for n, step in enumerate(steps):
        begin = times[step["id"], 0, "start"]
        end = times[steps[n + 1]["id"], 0, "start"] if n + 1 < len(steps) else total
        starts = [round(times[step["id"], i, "start"] - begin, 2) for i in range(len(step["beats"]))]
        assert all(a < b for a, b in zip(starts, starts[1:])), (step["id"], starts)
        writes = {}
        for s, i, w in cues:
            if s == step["id"]:
                writes.setdefault(str(i), []).append(round(max(starts[i], heard_at(w) - begin), 2))
        timings[step["id"]] = {
            "text": hashlib.sha256("\n".join(b["say"] for b in step["beats"]).encode()).hexdigest()[:16],
            "starts": starts,
            "writes": writes,
            "end": round(end - begin, 2)}
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{begin:.3f}", "-t", f"{end - begin:.3f}", "-i", recording, "-ac", "1", "-b:a", "64k",
                        "-map_metadata", "-1", str(folder / f"{step['id']}.mp3")], check=True)
        print(step["id"], timings[step["id"]]["end"], starts)
    print(f"{exact} of {len(said)} words heard exactly")
    (ROOT / board_file).with_suffix(".timings.json").write_text(json.dumps(timings, indent=1) + "\n", "utf-8", newline="\n")


if __name__ == "__main__":
    main(*sys.argv[1:])
