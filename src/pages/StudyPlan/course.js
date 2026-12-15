import { ministryBooks } from "../../../shared/studyMapBooks";
import { palette } from "./SubjectArt";

export const colors = (id) => ({ "--paper": palette(id).bg, "--ink": palette(id).ink });
export const nameOf = (subject) => subject.title.split(" · ")[0];
export const bookUrl = (id) =>
  ministryBooks[id]
    ? "https://moe.edu.ps/storage/app/class12/" + ministryBooks[id]
    : "https://www.moe.edu.ps/class12/books";

export function progress(subject, data) {
  const { plan, done } = data;
  const config = plan?.configurations?.[subject.id];
  const lessons = subject.lessons;
  const verified = lessons.filter((l) => done.includes(l.id)).length;
  const reported = lessons.filter((l) => !done.includes(l.id) && plan?.reportedDone?.includes(l.id)).length;
  const completed = verified + reported;
  const start = Math.max(
    0,
    lessons.findIndex((l) => l.id === config?.lessonId),
  );
  const next = lessons.slice(start).find((l) => !done.includes(l.id) && !plan?.reportedDone?.includes(l.id));
  return {
    config,
    verified,
    reported,
    completed,
    next,
    percent: Math.round((completed * 100) / lessons.length),
  };
}
