// Small drawings for the board. `show` lists the parts drawn so far.
const arabic = (n) => String(n).replace("-", "−").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

const twins = [{ id: "mohammad", name: "محمد", from: 32, to: 62, x: 330 }, { id: "khaled", name: "خالد", from: 29, to: 52, x: 110 }];
const top = (kg) => 290 - kg * 4;
export function Growth({ show }) {
  const gain = show.includes("gain");
  return <svg className="bd-graph" viewBox="0 0 440 350" role="img" aria-label="أعمدة كتلة محمد وخالد قبل عشر سنين واليوم">
    <line x1="10" x2="430" y1="290" y2="290" stroke="#dbe8df" strokeWidth="1.6" />
    {twins.filter((t) => show.includes(t.id)).map((t) => <g key={t.id}>
      <rect className="bd-before" x={t.x + 6} y={top(t.from)} width="58" height={t.from * 4} rx="5" />
      <rect className="bd-today" x={t.x - 64} y={top(t.to)} width="58" height={t.to * 4} rx="5" />
      {gain && <rect className="bd-gain" x={t.x - 64} y={top(t.to)} width="58" height={(t.to - t.from) * 4} rx="5" />}
      <text className="bd-tag" x={t.x + 35} y={top(t.from) - 8}>{arabic(t.from)}</text>
      <text className="bd-tag" x={t.x - 35} y={top(t.to) - 8}>{arabic(t.to)}</text>
      <text x={t.x + 35} y="308">قبل</text><text x={t.x - 35} y="308">اليوم</text>
      <text className="bd-name" x={t.x} y="338">{t.name}</text>
    </g>)}
  </svg>;
}

const at = (n) => 100 + (n + 2) * 65;
export function NumberLine({ show }) {
  return <svg className="bd-graph" viewBox="0 0 440 190" role="img" aria-label="خط الأعداد من سالب واحد إلى اثنين">
    <line x1="15" x2="425" y1="120" y2="120" stroke="#dbe8df" strokeWidth="1.6" />
    {[-2, -1, 0, 1, 2].map((n) => <g key={n}><line x1={at(n)} x2={at(n)} y1="113" y2="127" stroke="#dbe8df" strokeWidth="1.6" /><text x={at(n)} y="150">{arabic(n)}</text></g>)}
    {show.includes("hops") && [-1, 0, 1].map((n, i) => <g key={n}><path className="bd-hop" d={`M${at(n)} 112 Q${at(n) + 32.5} 50 ${at(n + 1)} 112`} /><text className="bd-tag is-dx" x={at(n) + 32.5} y="66">{arabic(i + 1)}</text></g>)}
    {[[-1, "س١"], [2, "س٢"]].map(([n, name]) => <g key={n}><circle className="bd-dot" cx={at(n)} cy="120" r="8" /><text className="bd-name" x={at(n)} y="180">{name[0]}<tspan dy="5" fontSize="18">{name[1]}</tspan></text></g>)}
  </svg>;
}

// Straight strokes are <line>, never <path>: the hand-drawn filter hides a path without a height.
const smooth = (f, from, to) => Array.from({ length: 61 }, (_, i) => from + ((to - from) * i) / 60).map((x, i) => `${i ? "L" : "M"}${x} ${f(x).toFixed(1)}`).join(" ");
const Sub = ({ x, y, n, className = "bd-name" }) => <text className={className} x={x} y={y}>س<tspan dy="5" fontSize="17">{n}</tspan></text>;
const Seg = ({ kind, from, to }) => <line className={`fig-${kind}`} x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />;
const Axes = ({ x, y }) => <>
  <Seg kind="axis" from={[12, y]} to={[428, y]} /><Seg kind="axis" from={[x, 326]} to={[x, 14]} />
  <text x="424" y={y - 10}>س</text><text x={x - 16} y="28">ص</text>
</>;

// The secant through two points of a curve, and the angle its line makes with the x axis.
const line = (x) => 280 - (x - 60) * 0.7;
const A = [190, line(190)], B = [350, line(350)];
export function Secant({ show }) {
  const has = (part) => show.includes(part);
  if (has("falling")) return <Falling show={show} />;
  const angle = (x, y) => `M${x + 45} ${y} A45 45 0 0 0 ${x + 36.9} ${y - 25.8}`;
  return <svg className="bd-graph" viewBox="0 0 440 335" role="img" aria-label="منحنى اقتران وقاطع يمر بالنقطتين أ و ب، والمثلث القائم تحته، وزاوية ميله">
    <Axes x={150} y={280} />
    {has("curve") && <path className="fig-curve" d={smooth((x) => line(x) + (x - 190) * (x - 350) * 0.0045, 156, 408)} />}
    {has("long") && <Seg kind="long" from={[34, line(34)]} to={A} />}
    {has("line") && <Seg kind="secant" from={[165, line(165)]} to={[405, line(405)]} />}
    {has("legs") && <><Seg kind="dash" from={A} to={[B[0], A[1]]} /><Seg kind="dash" from={B} to={[B[0], A[1]]} /></>}
    {has("dx") && <text className="bd-tag is-dx" x="282" y="214">Δس</text>}
    {has("dy") && <text className="bd-tag is-dy" x="378" y="142">Δص</text>}
    {has("angle") && <><path className="fig-angle" d={angle(60, 280)} /><text className="bd-tag is-dx" x="122" y="271">ي</text></>}
    {has("inner") && <><path className="fig-angle" d={angle(...A)} /><text className="bd-tag is-dx" x="252" y="181">ي</text></>}
    {[["a", "أ", A, 1], ["b", "ب", B, 2]].map(([id, name, [x, y], n]) => has(id) && <g key={id}>
      <Seg kind="guide" from={[x, has("legs") && n === 2 ? A[1] : y]} to={[x, 280]} /><Sub x={x} y="306" n={arabic(n)} />
      <circle className="bd-dot" cx={x} cy={y} r="8" /><text className="bd-name" x={x - 14} y={y - 15}>{name}</text></g>)}
  </svg>;
}

// A falling secant: from (0, ق(0)) down to (π, ق(π)), as in the Ministry's question.
export function Falling({ show }) {
  return <svg className="bd-graph" viewBox="0 0 440 335" role="img" aria-label="قاطع نازل زاويته مع الاتجاه الموجب لمحور السينات منفرجة">
    <Axes x={130} y={280} />
    <Seg kind="secant" from={[98, 48]} to={[362, 312]} />
    {show.includes("points") && <>
      <Seg kind="guide" from={[270, 220]} to={[270, 280]} />
      {[[130, 80], [270, 220]].map(([x, y]) => <circle key={x} className="bd-dot" cx={x} cy={y} r="8" />)}
      <text className="bd-name" x="114" y="306">٠</text><text className="bd-name" x="270" y="308">π</text></>}
    {show.includes("angle") && <><path className="fig-angle" d="M375 280 A45 45 0 0 0 298.2 248.2" /><text className="bd-tag is-dx" x="350" y="222">ي</text></>}
  </svg>;
}

// The textbook's company-sales graph, with one secant at a time.
const month = (m) => 45 + m * 52, sold = (v) => 285 - v * 40;
const known = { p1: [1, 2], p3: [3, 5], p6: [6, 3], p7: [7, 5] };
const secants = { up: ["p1", "p3"], flat: ["p3", "p7"], down: ["p3", "p6"] };
const knots = [[1, 2, 1.7], [3, 5, 1], [4, 5.5, 0], [6, 3, 0], [7, 5, 2.6]];
const sales = knots.slice(1).reduce((d, [x, y, m], i) => {
  const [x0, y0, m0] = knots[i], h = (x - x0) / 3;
  return `${d} C${month(x0 + h)} ${sold(y0 + m0 * h)} ${month(x - h)} ${sold(y - m * h)} ${month(x)} ${sold(y)}`;
}, `M${month(1)} ${sold(2)}`);
export function Sales({ show }) {
  const place = (id) => [month(known[id][0]), sold(known[id][1])];
  return <svg className="bd-graph" viewBox="0 0 440 335" role="img" aria-label="مبيعات شركة سيارات بالملايين خلال سبعة أشهر">
    <Axes x={45} y={285} />
    {show.includes("curve") && <path className="fig-curve" d={sales} />}
    {Object.keys(known).filter((id) => show.includes(id)).map((id) => { const [x, y] = place(id); return <g key={id}>
      <Seg kind="guide" from={[x, 285]} to={[x, y]} /><Seg kind="guide" from={[x, y]} to={[45, y]} />
      <text className="bd-tag" x={x} y="311">{arabic(known[id][0])}</text><text className="bd-tag" x="28" y={y + 8}>{arabic(known[id][1])}</text></g>; })}
    {Object.entries(secants).filter(([id]) => show.includes(id)).map(([id, [a, b]]) => <Seg key={id} kind={id} from={place(a)} to={place(b)} />)}
    {Object.keys(known).filter((id) => show.includes(id)).map((id) => <circle key={id} className="bd-dot" cx={place(id)[0]} cy={place(id)[1]} r="7" />)}
  </svg>;
}

// Part 3: √(2س + 1) and the secant of slope 1/2 from (0, 1), which meets it again at (4, 3).
const rx = (x) => 85 + x * 62, ry = (y) => 285 - y * 72;
export function Root({ show }) {
  const has = (part) => show.includes(part);
  const mark = (x, y, name, value) => <g>
    <Seg kind="guide" from={[rx(x), ry(y)]} to={[rx(x), 285]} />{x > 0 && <Seg kind="guide" from={[85, ry(y)]} to={[rx(x), ry(y)]} />}
    <circle className="bd-dot" cx={rx(x)} cy={ry(y)} r="8" /><text className="bd-name" x={rx(x) - (x ? 0 : 18)} y="313">{name}</text><text className="bd-tag" x="64" y={ry(y) + 8}>{value}</text></g>;
  return <svg className="bd-graph" viewBox="0 0 440 335" role="img" aria-label="منحنى جذر اثنين سين زائد واحد وقاطع ميله نصف يبدأ عند الصفر">
    <Axes x={85} y={285} />
    {has("curve") && <path className="fig-curve" d={smooth((px) => ry(Math.sqrt((2 * (px - 85)) / 62 + 1)), 85, 410)} />}
    {has("line") && <Seg kind="secant" from={[rx(-0.7), ry(0.65)]} to={[rx(5.2), ry(3.6)]} />}
    {has("a") && mark(0, 1, "٠", "١")}
    {has("b") && mark(4, 3, "٤", "٣")}
  </svg>;
}

// Part 4: س² from 1 to the right, 2س − 1 to its left. They meet at (1, 1).
const px = (x) => 220 + x * 58, py = (y) => 180 - y * 15;
export function Piecewise({ show }) {
  const has = (part) => show.includes(part);
  const mark = (x, y, name, value) => <g>
    <Seg kind="guide" from={[px(x), py(y)]} to={[px(x), 180]} /><Seg kind="guide" from={[px(x), py(y)]} to={[220, py(y)]} />
    <circle className="bd-dot" cx={px(x)} cy={py(y)} r="7" /><text className="bd-tag" x={px(x)} y={y > 0 ? 204 : 170}>{name}</text>
    <text className="bd-tag" x={x > 0 ? 200 : 242} y={py(y) + 8}>{value}</text></g>;
  return <svg className="bd-graph" viewBox="0 0 440 335" role="img" aria-label="اقتران متشعب: سين تربيع من الواحد لليمين، واثنين سين ناقص واحد على شماله">
    <Axes x={220} y={180} />
    {has("parabola") && <path className="fig-curve" d={smooth((x) => py(((x - 220) / 58) ** 2), px(1), px(3.05))} />}
    {has("straight") && <Seg kind="up" from={[px(-3), py(-7)]} to={[px(1), py(1)]} />}
    {has("up") && <Seg kind="secant" from={[px(1), py(1)]} to={[px(3), py(9)]} />}
    {has("low") && <Seg kind="long" from={[px(-2), py(-5)]} to={[px(1), py(1)]} />}
    {has("three") && mark(3, 9, "٣", "٩")}
    {has("minusTwo") && mark(-2, -5, "−٢", "−٥")}
    {has("one") && <><Seg kind="guide" from={[px(1), py(1)]} to={[px(1), 180]} /><circle className="bd-dot" cx={px(1)} cy={py(1)} r="7" /><text className="bd-tag" x={px(1)} y="204">١</text></>}
    {has("right") && <><Seg kind="secant" from={[px(1) + 10, 226]} to={[px(2.5), 226]} /><path className="fig-tip" d={`M${px(2.5) - 10} 217 l12 9 l-12 9`} /><text className="bd-name" x={px(2)} y="256">هـ &gt; ٠</text></>}
    {has("left") && <><Seg kind="secant" from={[px(1) - 10, 226]} to={[px(-0.9), 226]} /><path className="fig-tip" d={`M${px(-0.9) + 10} 217 l-12 9 l12 9`} /><text className="bd-name" x={px(-0.62)} y="256">هـ &lt; ٠</text></>}
  </svg>;
}

// Part 4: a body on a straight road, its distance ف measured from the point و.
const metre = (m) => 60 + m * 9.4;
export function Road({ show }) {
  const has = (part) => show.includes(part);
  const body = (x, label) => <g><rect className="fig-body" x={x - 21} y="122" width="42" height="24" rx="7" /><circle className="fig-wheel" cx={x - 11} cy="148" r="6" /><circle className="fig-wheel" cx={x + 11} cy="148" r="6" />{label && <text className="bd-tag" x={x} y="106">{label}</text>}</g>;
  return <svg className="bd-graph" viewBox="0 0 440 260" role="img" aria-label="جسم يتحرك على خط مستقيم وبعده يقاس من النقطة و">
    <Seg kind="axis" from={[18, 156]} to={[424, 156]} />
    {has("point") && <><circle className="bd-dot" cx={metre(0)} cy="156" r="8" /><text className="bd-name" x={metre(0)} y="192">و</text></>}
    {has("body") && <>{body(250)}<Seg kind="dash" from={[metre(0), 212]} to={[250, 212]} /><text className="bd-tag is-dx" x="155" y="242">ف</text></>}
    {has("zero") && body(metre(0), "ن = ٠")}
    {has("three") && <>{body(metre(33), "ن = ٣")}<circle className="bd-dot" cx={metre(33)} cy="156" r="6" /></>}
    {has("first") && body(metre(9), "ن = ١")}
    {has("end") && body(380, "ن = أ")}
    {has("gone") && <><Seg kind="dash" from={[metre(0), 212]} to={[metre(33), 212]} /><text className="bd-tag is-dx" x={metre(16.5)} y="242">٣٣ م</text></>}
  </svg>;
}
