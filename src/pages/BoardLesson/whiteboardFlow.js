// The board in front of the student at `beat` of `step`: one clean board at a time, wiped at
// each section and at each beat with a `page`. All of its lines are listed from the start,
// with `on` only for the pieces written so far, so nothing moves while the teacher writes.
// `wrote` counts the pieces of the current beat that the voice has already reached.
export function boardAt(lesson, { step, beat, wrote = Infinity }) {
  const s = lesson.steps[step];
  const from = Math.max(0, s.beats.findLastIndex((b, i) => i <= beat && b.page));
  const next = s.beats.findIndex((b, i) => i > from && b.page);
  const to = next < 0 ? s.beats.length : next;
  const { heading = s.heading, keep = [] } = s.beats[from].page ?? {};
  const lines = [];
  s.beats.slice(from, to).forEach((b, k) => (b.write ?? []).forEach((w, i) => {
    const at = from + k;
    if (w.text) lines.push({ key: `${at}-${i}`, beat: at, tone: w.tone ?? "work", parts: [] });
    lines.at(-1).parts.push({ text: w.text ?? w.more, on: at < beat || (at === beat && i < wrote) });
  }));
  return { key: `${s.id}-${from}`, heading, keep, lines,
    figure: s.beats.slice(from, to).some((b) => b.fig) ? s.figure : null,
    show: s.beats.slice(0, beat + 1).findLast((b) => b.fig)?.fig ?? [] };
}

// Where the lesson is once the voice has reached `time`: the beat, how many of its pieces are
// written, and whether to stop there because its question waits for the student.
export function follow({ starts, writes = {} }, beats, beat, time) {
  let at = beat, wait = false;
  while (at + 1 < beats.length && time >= starts[at + 1] - 0.03) {
    if (beats[at].ask) { wait = true; break; }
    at++;
  }
  return { beat: at, wait, wrote: wait ? Infinity : (writes[at] ?? []).filter((t) => time >= t).length };
}
