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
