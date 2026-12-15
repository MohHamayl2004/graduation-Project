// Illustration themes only. The learning map supplies the subjects and their order.
const colors = {
  math: { bg: "#B6E0FD", ink: "#103665" },
  physics: { bg: "#FFDC84", ink: "#562C17" },
  chemistry: { bg: "#FFBFB2", ink: "#652338" },
  arabic: { bg: "#D9C7FF", ink: "#3F236F" },
  islamic: { bg: "#A7E8C9", ink: "#094D40" },
  history: { bg: "#FFD4A5", ink: "#662914" },
  literature: { bg: "#F4C5E0", ink: "#622247" },
  technology: { bg: "#9DE7EB", ink: "#093D61" },
};

export function palette(id) {
  return colors[id === "artsMath" ? "math" : id] ?? { bg: "#C8E6E7", ink: "#164657" };
}

function Glint({ x, y, r = 9, fill = "#fffef2" }) {
  return <path fill={fill} transform={`translate(${x} ${y}) scale(${r / 10})`}
    d="M0-11Q1-1 10 0Q1 1 0 11Q-1 1-10 0Q-1-1 0-11Z" />;
}

function Mathematics() {
  return <>
    <g transform="rotate(-12 114 106)">
      <rect x="42" y="34" width="141" height="137" rx="13" fill="#214C9A" />
      <rect x="42" y="29" width="141" height="137" rx="13" fill="#FCFDFC" />
      <path d="M55 52h116M55 71h116M55 90h116M55 109h116M55 128h116M55 147h116M62 41v114M81 41v114M100 41v114M119 41v114M138 41v114M157 41v114"
        stroke="#BCDDF7" strokeWidth="1.3" fill="none" />
      <path d="M56 128H170l-5-4m5 4-5 4M81 151V41l-4 5m4-5 4 5" fill="none" stroke="#173C76" strokeWidth="2.5" />
      <path d="M60 86Q119 186 166 43" stroke="#286DEF" strokeWidth="5.5" fill="none" />
      <g fill="#FF6B32" stroke="#fff" strokeWidth="2">
        <circle cx="81" cy="114" r="6.5" /><circle cx="148" cy="88" r="6.5" />
      </g>
    </g>
    <g transform="rotate(12 157 130)">
      <path d="M109 91Q109 83 115 88L212 165Q219 171 210 171H114Q109 171 109 166ZM133 130V151H160Z"
        fill="#D35A1D" fillRule="evenodd" />
      <path d="M109 86Q109 78 115 83L212 160Q219 166 210 166H114Q109 166 109 161ZM130 123V147H161Z"
        fill="#FFB62C" fillRule="evenodd" />
      <path d="M111 85V161Q111 164 115 164H209M130 148H162L130 122" fill="none" stroke="#FFE57C" strokeWidth="2.6" />
      <path d="M118 165v-8m8 8v-5m8 5v-5m8 5v-5m8 5v-8m8 8v-5m8 5v-5m8 5v-5m8 5v-8m8 8v-5m8 5v-5"
        stroke="#954327" strokeWidth="2" fill="none" />
    </g>
    <g transform="translate(27 38)">
      <path fill="#1F67D8" d="M0 15 26 27V57L0 43Z" />
      <path fill="#163E90" d="M26 27 53 14V43L26 57Z" />
      <path fill="#75BDF9" d="M0 15 26 1 53 14 26 27Z" />
      <path fill="none" stroke="#DDF8FF" strokeWidth="2" d="M1 15 26 27 52 14M26 27V55" />
    </g>
    <circle cx="193" cy="69" r="13" fill="#EC6132" />
    <circle cx="190" cy="65" r="10" fill="#FF8344" />
    <circle cx="187" cy="62" r="3.5" fill="#FFD189" />
    <Glint x={59} y={23} /><Glint x={207} y={103} r={7} /><Glint x={26} y={133} r={6} fill="#2669BF" />
  </>;
}

function Physics() {
  return <>
    <g transform="rotate(22 119 106)">
      <g fill="none" stroke="#CA8422" strokeWidth="1.7">
        <path d="M72 72C12 27-17 162 63 158M69 61C22-13-54 167 57 172M165 71C226 15 245 143 181 160M165 57C215-11 281 154 179 172" />
        <path d="M30 85 32 93 38 87M208 70 216 75 217 67" strokeWidth="3" />
      </g>
      <path d="M73 64V116a46 46 0 0 0 92 0V64" fill="none" strokeWidth="39" stroke="#9E342C" />
      <path d="M65 55V109a46 46 0 0 0 92 0V55" fill="none" strokeWidth="39" stroke="#F04833" />
      <path d="M54 84V111Q54 148 89 161" strokeWidth="5" fill="none" stroke="#FF9570" />
      <path d="M65 55V87M157 55V87" strokeWidth="39" stroke="#F9F8EF" />
      <path d="M45.5 55 55 43H94L84.5 55ZM137.5 55 147 43H186L176.5 55Z" fill="#91BCD8" />
      <path d="M84.5 55 94 43V77L84.5 87ZM176.5 55 186 43V77L176.5 87Z" fill="#26537E" />
      <path d="M84.5 87 94 77V117L84.5 107ZM176.5 87 186 77V117L176.5 117Z" fill="#BB342B" />
      <path d="M66 60v17M57.5 68.5h17M149 68.5h17" fill="none" stroke="#234475" strokeWidth="4" />
    </g>
    <path fill="#263B73" d="M143 15 86 80H115L92 129 164 59H131Z" />
    <path fill="#FEF8CC" d="M137 9 81 74H111L89 120 157 54H125Z" />
    <circle cx="47" cy="37" r="10" fill="#2389B6" />
    <circle cx="44" cy="33" r="3" fill="#A3F7FD" />
    <circle cx="179" cy="155" r="11" fill="#244884" />
    <path d="M174 155H184" stroke="#fff" strokeWidth="3" />
    <Glint x={194} y={45} r={11} /><Glint x={26} y={119} /><Glint x={161} y={177} r={6} />
  </>;
}

function Chemistry() {
  return <>
    <g stroke="#FFF7E0" strokeWidth="5" fill="#913974">
      <path d="M38 81 49 46 84 31M49 46 23 29M149 38 184 24 211 51 201 82" fill="none" />
      <circle cx="49" cy="46" r="11" /><circle cx="23" cy="29" r="6" /><circle cx="184" cy="24" r="8" />
      <circle cx="211" cy="51" r="12" fill="#FA714D" />
    </g>
    <g transform="rotate(14 173 127)">
      <path fill="#E8C4F8" stroke="#FFF6F5" strokeWidth="5" d="M157 64V99a40 40 0 1 0 31 0V64Z" />
      <path fill="#783FB5" d="M137 127Q150 119 172 126T209 126A37 37 0 1 1 137 127Z" />
      <path d="M172 165Q192 164 197 148" fill="none" stroke="#C474F1" strokeWidth="5" />
      <rect x="151" y="55" width="44" height="11" rx="5.5" fill="#FFF5F3" />
      <circle cx="185" cy="117" r="4" fill="#8435AE" />
      <circle cx="175" cy="135" r="5" fill="#E2ACFF" />
    </g>
    <g transform="rotate(-8 95 115)">
      <path fill="#D2FAF2" stroke="#135772" strokeWidth="3.5" d="M73 51V93L29 157Q17 177 44 177H147Q174 177 161 157L117 93V51Z" />
      <path fill="#009A9F" d="M62 118Q78 111 99 118T130 119L157 159Q165 172 146 172H44Q27 172 35 158Z" />
      <path fill="#32CBB3" d="M38 154 62 118Q78 111 99 118T130 119L140 134Q109 132 92 143T38 154Z" />
      <path fill="none" stroke="#FFFDF3" strokeWidth="6" d="M84 65V96L48 149" />
      <path d="M107 87H116M111 98H120M117 109H127M134 134H143M139 145H150M139 156H157" stroke="#195A75" strokeWidth="3" />
      <rect x="65" y="43" width="60" height="14" rx="7" fill="#FFFEF7" stroke="#135772" strokeWidth="3" />
      <circle cx="79" cy="139" r="6" fill="#67F3DD" /><circle cx="111" cy="157" r="4" fill="#67F3DD" />
      <circle cx="103" cy="99" r="5" fill="#10B7B2" />
    </g>
    <circle cx="94" cy="30" r="7" stroke="#FFF0EA" strokeWidth="3" fill="#11A6A0" />
    <circle cx="116" cy="15" r="4" fill="#139196" />
    <Glint x={30} y={111} /><Glint x={148} y={69} r={7} /><Glint x={209} y={99} r={6} />
  </>;
}

function OpenBook() {
  return <g>
    <path fill="#352F69" d="M20 84Q68 70 120 97Q174 68 220 85L212 164Q166 159 128 177Q120 184 112 177Q72 159 28 164Z" />
    <path fill="#E7B36E" d="M24 78Q65 71 120 94Q159 72 216 78L208 158Q162 154 120 172Q78 154 32 158Z" />
    <path fill="none" stroke="#FFF0BB" strokeWidth="2" d="M34 152Q88 150 120 168Q162 149 207 152M35 147Q83 145 120 164Q163 145 207 147" />
    <path fill="#FFF9E8" d="M28 67Q81 62 120 92V163Q81 137 36 141Z" />
    <path fill="#FFEFCE" d="M120 92Q159 62 212 67L204 141Q159 137 120 163Z" />
    <path fill="#F2D698" d="M111 86 120 92 128 86 120 163Z" />
    <path fill="#E86143" d="M163 142 159 177 168 171 177 176 180 140Z" />
  </g>;
}

function Arabic() {
  return <>
    <g transform="rotate(6 120 112)">
      <OpenBook />
      <path d="M49 92Q72 86 99 104M50 102Q70 97 92 109M51 115Q74 111 98 126M51 125Q70 122 83 130M138 130Q167 112 191 115M139 140Q167 122 181 125"
        fill="none" stroke="#9E76AC" strokeWidth="3" />
      <path d="M143 91C104 101 123 132 153 109C165 101 160 87 152 95C139 110 177 112 184 94L183 87"
        fill="none" stroke="#49236E" strokeWidth="5" />
      <path fill="#49236E" d="m169 109 4 4-4 4-4-4Z" />
    </g>
    <g transform="translate(132 95) rotate(36)">
      <path fill="#46215D" d="M-9-49V-93Q0-106 9-93V-49Z" />
      <path fill="#7954B8" d="M-9-49V-93Q-6-98-2-98V-49Z" />
      <rect x="-12" y="-53" width="24" height="9" rx="3" fill="#F49A32" />
      <path fill="#C26B23" d="M-9-44H9L14-25 0 4-14-25Z" />
      <path fill="#FFCE61" d="M-9-44H9L14-28 0 3-14-28Z" />
      <path fill="#FFE7A3" d="M-8-42H0V1L-12-28Z" />
      <path d="M0-22V2" stroke="#56246B" strokeWidth="2" /><circle cy="-22" r="3.7" fill="#56246B" />
    </g>
    <g transform="rotate(-9 51 149)">
      <rect x="25" y="139" width="55" height="41" rx="10" fill="#372059" />
      <path d="M31 140V134L40 130V124H65V130L74 134V140Z" fill="#6341A0" />
      <rect x="36" y="120" width="33" height="8" rx="3" fill="#F88A47" />
      <path d="M33 165V150Q33 146 38 146H43" stroke="#AD8DEE" fill="none" strokeWidth="4" />
      <Glint x={59} y={158} r={9} fill="#FFCA5F" />
    </g>
    <Glint x={85} y={37} r={12} /><Glint x={209} y={51} /><Glint x={59} y={52} r={5} fill="#7346A5" />
  </>;
}

function Islamic() {
  return <>
    <path d="M44 161V94Q44 60 93 35L120 13 147 35Q196 60 196 94V161" fill="#79CFB1" stroke="#F8F8D5" strokeWidth="4" />
    <path d="M57 150V97Q57 64 100 44L120 28 140 44Q183 64 183 97V150" fill="#41AE94" />
    {[34,206].map((x,i) => <g key={x} transform={`translate(${x} ${i ? 38 : 50})`}>
      <path d="M0-24V3M-8 16 0 3 8 16Z" fill="#0B615B" stroke="#0B615B" strokeWidth="2" />
      <path d="M-8 17H8L6 35H-6Z" fill="#FFD35F" stroke="#0B615B" strokeWidth="3" />
      <path d="M0 19V32" stroke="#FFF8CC" strokeWidth="4" />
    </g>)}
    <g transform="rotate(-9 120 112)">
      <rect x="68" y="51" width="106" height="132" rx="8" fill="#123C4C" />
      <rect x="73" y="49" width="97" height="129" rx="5" fill="#FFF1B7" />
      <path d="M78 173H165M78 169H166" stroke="#E3BB67" strokeWidth="1.5" />
      <rect x="68" y="42" width="106" height="124" rx="7" fill="#066157" />
      <path d="M76 42H85V166H76Z" fill="#0B4649" />
      <path d="M91 63Q101 63 101 51H153Q153 63 164 63V144Q153 144 153 157H101Q101 144 91 144Z" fill="none" stroke="#E7C46D" strokeWidth="2" />
      <g transform="translate(127 104)">
        <path d="M0-36 11-25 25-25 25-11 36 0 25 11 25 25 11 25 0 36-11 25-25 25-25 11-36 0-25-11-25-25-11-25Z" fill="#FFD575" />
        {[0,45,90,135,180,225,270,315].map(a => <path key={a} d="M0-4-6-16 0-29 6-16Z" transform={`rotate(${a})`} fill="#0D7663" />)}
        <circle r="8" fill="#FFE299" />
        <circle r="4" fill="#136055" />
      </g>
      <path fill="#EB7B4B" d="M134 166H149V193L141 187 134 193Z" />
    </g>
    <Glint x={43} y={130} r={12} /><Glint x={199} y={110} r={10} /><Glint x={72} y={30} r={6} />
  </>;
}

function History() {
  return <>
    <circle cx="142" cy="73" r="57" fill="#F59655" />
    <path d="M48 146V72H177V146Z" fill="#9E472D" />
    <path d="M47 141V77H76V141M108 141V77H137V141" fill="#6B3428" />
    {[45,77,108,139].map(x => <g key={x} transform={`translate(${x} 0)`}>
      <path d="M0 83H19L21 139H-2Z" fill="#FFDE9E" />
      <path d="M14 83H19L21 139H14Z" fill="#CF7342" />
      <path d="M4 88V136M10 88V136" stroke="#E4964F" strokeWidth="2.4" />
      <rect x="-4" y="76" width="27" height="9" rx="2" fill="#FFF0BB" />
      <rect x="-4" y="138" width="27" height="8" rx="2" fill="#FFF0BB" />
    </g>)}
    <path d="M28 66 103 21 179 66V78H28Z" fill="#CA6837" />
    <path d="M26 66 103 19 182 66Z" fill="#FFE9B0" />
    <path d="M47 60 103 28 159 60Z" fill="#E0914C" />
    <circle cx="103" cy="48" r="8" fill="#FFE6A3" />
    <path d="M37 73H172" stroke="#FFC680" strokeWidth="3" strokeDasharray="5 6" />
    <path d="M34 146H169V155H178V165H25V155H34Z" fill="#BA5634" />
    <path d="M26 155H177V159H26ZM34 145H170V150H34Z" fill="#FFD188" />
    <g transform="rotate(21 165 133)">
      <path d="M132 96H195V170H132Z" fill="#FFF2C6" />
      <path d="M132 102H195V111H132ZM132 157H195V170H132Z" fill="#F3C480" />
      <rect x="117" y="88" width="86" height="17" rx="8.5" fill="#FFE0A0" />
      <rect x="117" y="160" width="86" height="17" rx="8.5" fill="#FFC969" />
      <g fill="#96432D" stroke="#FFF2C6" strokeWidth="2">
        <ellipse cx="124" cy="96" rx="6" ry="8" /><ellipse cx="124" cy="168" rx="6" ry="8" />
      </g>
      <path d="M143 119H182M143 126H176M143 133H184M143 140H163" fill="none" stroke="#B5633D" strokeWidth="3" />
      <path d="M167 147V171L174 165 181 171V148Z" fill="#CA4627" />
      <circle cx="174" cy="146" r="10" fill="#E85A35" stroke="#F2915C" strokeWidth="3" />
    </g>
    <Glint x={41} y={32} /><Glint x={202} y={60} r={11} /><Glint x={19} y={129} r={6} />
  </>;
}

function Technology() {
  return <>
    <g stroke="#14708C" strokeWidth="3" fill="none">
      <path d="M93 54V30H54M107 54V19M131 54V35L148 18H174M42 121H21V80M185 72H217V103" />
      <g fill="#FFFEF4">
        <circle cx="54" cy="30" r="5" /><circle cx="107" cy="19" r="5" />
        <circle cx="174" cy="18" r="5" /><circle cx="21" cy="80" r="5" /><circle cx="217" cy="103" r="5" />
      </g>
    </g>
    <rect x="36" y="48" width="162" height="108" rx="10" fill="#132E60" />
    <rect x="36" y="43" width="162" height="106" rx="10" fill="#26518E" />
    <rect x="44" y="51" width="146" height="88" rx="5" fill="#0A325B" />
    <path d="M53 51H141L89 139H44V60Q44 51 53 51Z" fill="#113D71" />
    <path d="M36 148H198L219 171V174Q218 181 211 181H23Q16 181 15 174V171Z" fill="#184679" />
    <path d="M36 148H198L219 171H15Z" fill="#E8F6FF" />
    <path d="M45 155H168M39 161H171" fill="none" stroke="#4A96C2" strokeWidth="4" strokeDasharray="8 5" />
    <path d="M95 171 98 166H136L139 171" fill="#7EBADA" />
    <path d="M79 78 59 95 79 112M121 78 141 95 121 112" fill="none" stroke="#4EE6D6" strokeWidth="8" />
    <path d="M108 72 92 118" stroke="#FFCB56" strokeWidth="7" />
    <g transform="translate(176 125) rotate(14)">
      {[0,90,180,270].map(angle => <path key={angle} transform={`rotate(${angle})`}
        d="M-17-25V-35M-6-25V-35M6-25V-35M17-25V-35" stroke="#E78835" strokeWidth="5" />)}
      <rect x="-28" y="-28" width="56" height="56" rx="9" fill="#EA7433" />
      <rect x="-28" y="-32" width="56" height="56" rx="9" fill="#FFBF54" />
      <rect x="-18" y="-22" width="36" height="36" rx="4" fill="#064767" />
      <path d="M-11 5V-14H8" fill="none" stroke="#28C7CB" strokeWidth="4" />
      <Glint x={6} y={2} r={7} />
    </g>
    <Glint x={204} y={39} r={11} /><Glint x={24} y={49} /><Glint x={61} y={64} r={5} />
  </>;
}

const art = {
  math: Mathematics, artsMath: Mathematics, physics: Physics, chemistry: Chemistry,
  islamic: Islamic, arabic: Arabic, literature: Arabic, history: History, technology: Technology,
};

export default function SubjectArt({ id }) {
  const Scene = art[id] ?? OpenBook;
  return <svg viewBox="0 0 240 204" width="100%" aria-hidden="true" focusable="false"
    strokeLinecap="round" strokeLinejoin="round" style={{ display: "block" }}>
    <ellipse cx="120" cy="181" rx="81" ry="9" fill={palette(id).ink} opacity=".13" />
    <Scene />
  </svg>;
}
