const format = n => Number(n.toFixed(3));

export default function BoardPlot({ board }) {
  const { kind, a, b, c, at, from, to } = board;
  const tangent = kind === "tangent" || kind === "comparison";
  const area = kind === "area" || kind === "comparison";
  const f = x => a * x * x + b * x + c;
  const slope = 2 * a * at + b;
  const primitive = x => a * x ** 3 / 3 + b * x * x / 2 + c * x;
  const anchors = [0, ...(area ? [from, to] : []), ...(tangent ? [at] : [])];
  const left = Math.min(...anchors), right = Math.max(...anchors);
  const pad = right === left ? 3 : Math.max(.01, (right - left) * .28);
  const lo = left - pad, hi = right + pad;
  const vertex = a ? -b / (2 * a) : lo;
  const values = [0, f(lo), f(hi), f(Math.max(lo, Math.min(vertex, hi)))];
  const bottom = Math.min(...values), top = Math.max(...values);
  const X = x => 26 + 348 * (x - lo) / (hi - lo);
  const Y = y => 178 - 148 * (y - bottom) / Math.max(1e-10, top - bottom);
  // A quadratic Bezier exactly represents the polynomial on any interval.
  const curve = (u, v) => {
    const mid = (u + v) / 2;
    const control = 2 * f(mid) - (f(u) + f(v)) / 2;
    return `M${X(u)},${Y(f(u))} Q${X(mid)},${Y(control)} ${X(v)},${Y(f(v))}`;
  };
  const line = x => f(at) + slope * (x - at);
  const formula = [[a, "x²"], [b, "x"], [c, ""]].filter(([n]) => n)
    .map(([n, power], i) => (n < 0 ? " − " : i ? " + " : "") +
      (power && Math.abs(n) === 1 ? "" : Math.abs(n)) + power).join("") || "0";
  return <figure className="board-plot" dir="ltr">
    <figcaption>f(x) = {formula}</figcaption>
    <svg viewBox="0 0 400 206" role="img" aria-label={`منحنى الدالة ${formula}`}>
      {area && <path className="plot-area" fill="#29ae8270"
        d={curve(from, to) + ` L${X(to)},${Y(0)} L${X(from)},${Y(0)} Z`} />}
      <path d={`M12,${Y(0)} H385 M${X(0)},194 V12`} fill="none" stroke="#829b97" />
      <g fontSize="13" fill="#415953" textAnchor="middle">
        <text x="392" y={Y(0)+4}>x</text><text x={X(0)+12} y="14">y</text>
        {[...new Set(anchors)].map(x => <text key={x} x={X(x) + (x === 0 ? -8 : 0)} y={Y(0)+16}>{format(x)}</text>)}
      </g>
      <path className="plot-curve" d={curve(lo, hi)} pathLength="1" fill="none" stroke="#165dba" strokeWidth="3" />
      {tangent && <g className="plot-tangent">
        <svg x="10" y="10" width="380" height="180" viewBox="10 10 380 180" overflow="hidden">
          <line x1={X(lo)} y1={Y(line(lo))} x2={X(hi)} y2={Y(line(hi))} stroke="#c45112" strokeWidth="2.5" />
        </svg>
        <circle cx={X(at)} cy={Y(f(at))} r="5" fill="#c45112" stroke="white" strokeWidth="2" />
      </g>}
    </svg>
    <div>
      {tangent && <span style={{ color: "#ac440e" }}>f′({at}) ≈ {format(slope)}</span>}
      {area && <span style={{ color: "#10654e" }}>∫<sub>{from}</sub><sup>{to}</sup> f(x) dx ≈ {format(primitive(to) - primitive(from))}</span>}
    </div>
  </figure>;
}
