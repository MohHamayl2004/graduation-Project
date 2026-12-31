import { ArrowLeft, Check, Lock } from "lucide-react";

// The first thing a student sees in a lesson: every activity, what is done, and where to go next.
export default function LessonMenu({ items, busy, onOpen, children }) {
  const next = items.find((item) => !item.soon && !item.locked && !item.done && item.step);
  return (
    <>
      <ol className="lm-list">
        {items.map(({ kind, title, about, art, soon, locked, done, state, progress, action }) => (
          <li key={kind} className={kind === "intro" ? "is-main" : undefined}>
            <button
              type="button"
              data-testid={"path-" + kind}
              data-next={next?.kind === kind || undefined}
              disabled={Boolean(busy || soon || locked)}
              onClick={() => onOpen(kind)}
            >
              <img className="lm-icon" src={art} alt="" width="256" height="256" />
              <span className="lm-text">
                <strong>{title}</strong>
                <span>{locked || about}</span>
                {progress > 0 && progress < 100 && <progress value={progress} max="100" aria-label={"تقدّمك في " + title} />}
              </span>
              <span className={"lm-state" + (done ? " is-done" : "")}>
                {soon ? "قريبًا" : locked ? <><Lock size={15} />مقفل</> : done ? <><Check size={16} />{state || "مكتمل"}</> : state}
              </span>
              {!soon && !locked && <span className="lm-go">{action}<ArrowLeft size={18} /></span>}
            </button>
          </li>
        ))}
      </ol>
      {children}
    </>
  );
}
