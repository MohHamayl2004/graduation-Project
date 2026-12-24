// Renders the quiz math markup (see mathMarkup.js): fractions, powers, roots and piecewise functions.
import { parseMath } from "./mathMarkup.js";

// Arabic math runs right to left, so a minus sign stands to the right of its
// number, as in the Ministry's papers. A Greek letter is isolated: on its own it
// would pull the digits beside it to its other side.
const plain = (text) => text.split(/([πΔ])/).map((part, j) => (j % 2 ? <bdi key={j}>{part}</bdi> : part));

function render(nodes) {
  return nodes.map((n, i) => {
    if (typeof n === "string") return <span key={i}>{plain(n)}</span>;
    if (n.sub) return <sub key={i} className="qz-sub">{render(n.sub)}</sub>;
    if (n.sup) return <sup key={i} className="qz-sup">{render(n.sup)}</sup>;
    if (n.root || n.cbrt) return <span key={i} className="qz-root" role="math">
      {n.cbrt && <span className="qz-root-index">٣</span>}
      <svg className="qz-root-sign" viewBox="0 0 10 20" preserveAspectRatio="none" aria-label={n.cbrt ? "الجذر التكعيبي لـ" : "جذر"}><path d="M10 12 7.6 10.5 4.6 19 0 .6" /></svg>
      <span className="qz-root-body">{render(n.root || n.cbrt)}</span></span>;
    if (n.cases) return <span key={i} className="qz-cases" role="math">{n.cases.map((line, k) => <span key={k}>{render(line)}</span>)}</span>;
    return <span key={i} className="qz-frac" role="math"><span className="qz-num">{render(n.num)}</span><span className="qz-den">{render(n.den)}</span></span>;
  });
}

export default function MathText({ children, className = "" }) {
  return <span className={`qz-math ${className}`}>{render(parseMath(String(children)))}</span>;
}
