// Pure data contract shared by the standalone backend and the browser.
const kinds = ["none", "steps", "curve", "tangent", "area", "comparison", "groups", "fraction", "process", "illustration"];
const numbers = ["a", "b", "c", "at", "from", "to"];
export const boardSchema = {
  type: "object", additionalProperties: false, required: ["kind", "lines", ...numbers, "quantities", "icons", "labels", "scene"],
  properties: {
    kind: { type: "string", enum: kinds },
    lines: { type: "array", items: { type: "string" } },
    ...Object.fromEntries(numbers.map(key => [key, { type: "number" }])),
    quantities: { type: "array", items: { type: "integer" } },
    icons: { type: "array", items: { type: "string" } },
    labels: { type: "array", items: { type: "string" } },
    scene: { type: "string" },
  },
};

export const boardInstructions = `
Choose board.kind for this question only. The student controls whether to display the visual.
Use none for greetings, short facts, text-only requests or no useful visual.
Teach creatively. Invent a concrete example suited to the student and topic. Vary the setting across turns. Connect what changes in the scene to the underlying principle. Invite a prediction when useful. Do not repeat a stock example. Explain in Arabic, and match the spoken order to the visual.
For elementary addition choose groups with quantities=[first,second], two positive integers totaling at most 20, icons=[one relevant emoji]. Show the equation in lines. For a fraction of a whole use fraction with quantities=[numerator,denominator], 0<=numerator<=denominator<=16, and describe the equal parts.
For cause and effect, cycles, or timelines use process. For an idea best seen as a picture, such as a cross section, habitat, or physical analogy, use illustration. For both give 2-5 short Arabic labels (max 36 characters each) and exactly one matching emoji per label in icons. These must teach the idea even without an image.
Only for illustration, provide scene: an original English visual brief (30-480 characters) for an educational artist. Describe spatial relationships, composition, and the concept to notice. No names of students, personal data, quotations, text, numbers, equations, links, or labels. Never rely on a generated picture to count or prove a result.
For unused quantities, icons and labels return []; for unused scene return "".
Use steps for worked equations, derivations, or a requested board explanation.
For a graph of f(x)=a*x^2+b*x+c use curve, tangent (derivative at x=at), area (definite integral from x=from to x=to), or comparison (both).
Choose a graph when it clarifies the concept. For derivative vs integral, use the example f(x)=x^2, at=1, from=0, to=2 unless another example is requested. State the example in text.
Never approximate unsupported functions with a quadratic. Use steps instead.
اكتب كل ما يراه الطالب بالعربية حتى إن كان السؤال بالإنجليزية. اكتب في كل سطر على السبورة شرحًا عربيًا قصيرًا للخطوة ثم المعادلة عند الحاجة. اختم بجواب واضح بالعربية. اجعل جميع تسميات الرسم بالعربية. لا تعرض ترجمة إنجليزية ولا سطورًا من الرموز وحدها.
For a visual put 1-5 concise Arabic steps in lines, one per string. Keep Arabic prose outside $...$ and use LaTeX inside only for mathematical notation. Keep the full Arabic explanation in text for speech and chat, without reading markup. No code, HTML or URLs.
For none use lines=[] and for unused numbers use 0. Example board for comparison:
{"kind":"comparison","lines":["نبدأ بالاقتران $f(x)=x^2$","ميل المماس عند الواحد $f'(1)=2$","المساحة تحت المنحنى $∫_0^2 x^2 dx=8/3$"],"a":1,"b":0,"c":0,"at":1,"from":0,"to":2,"quantities":[],"icons":[],"labels":[],"scene":""}`;

// Preserve math notation. Reject English prose in generated visuals so that
// the board can fall back to the Arabic answer instead of inventing a translation.
export function arabicBoard(board, answer) {
  const arabic = /[\u0621-\u064a]/;
  const foreign = line => /[A-Za-z]{2,}/.test(line.replace(/\$[^$]+\$/g, ""));
  const invalid = !board || board.labels?.some(label => !arabic.test(label) || foreign(label))
    || board.lines.some(foreign);
  if (!invalid) return board;
  const lines = answer.split(/\n+|[.!؟](?=\s|$)/).map(s=>s.trim())
    .filter(s=>arabic.test(s) && !foreign(s) && s.length <= 180).slice(0, 5);
  return validateBoard({kind:"steps", lines});
}

function icon(value) {
  return typeof value === "string" && /^\p{Extended_Pictographic}\uFE0F?$/u.test(value) ? value : "●";
}

export function validateBoard(value) {
  if (!value || !kinds.includes(value.kind) || value.kind === "none") return null;
  const diagram = ["process", "illustration"].includes(value.kind);
  if (!Array.isArray(value.lines) || (!diagram && !value.lines.length) || value.lines.length > 5 ||
      value.lines.some(line => typeof line !== "string" || !line.trim() || line.length > 180 ||
        /[\r\n]|<\/?[a-z]+[\s>]|https?:\/\//i.test(line))) return null;
  const board = { kind: value.kind, lines: value.lines.map(line => line.trim()) };
  if (board.kind === "steps") return board;
  if (["groups", "fraction"].includes(board.kind)) {
    const q = value.quantities;
    if (!Array.isArray(q) || q.length !== 2 || !q.every(Number.isInteger)) return null;
    const [first, second] = q;
    if (board.kind === "groups") {
      if (first < 1 || second < 1 || first + second > 20) return null;
      board.icons = [icon(value.icons?.[0])];
    } else if (first < 0 || second < 1 || first > second || second > 16) return null;
    return { ...board, quantities: [first, second] };
  }
  if (diagram) {
    const labels = value.labels;
    if (!Array.isArray(labels) || labels.length < 2 || labels.length > 5 ||
        labels.some(s => typeof s !== "string" || !s.trim() || s.length > 36 || /[<>\r\n]/.test(s))) return null;
    board.labels = labels.map(s => s.trim());
    board.icons = labels.map((_, i) => icon(value.icons?.[i]));
    if (board.kind === "illustration" && typeof value.scene === "string" &&
        /^[A-Za-z ,.';:()!?-]{30,480}$/.test(value.scene) && !/www\.|https?:/i.test(value.scene)) {
      board.scene = value.scene;
    }
    return board;
  }
  for (const key of numbers) {
    if (!Number.isFinite(value[key]) || Math.abs(value[key]) > 100) return null;
    board[key] = value[key];
  }
  if (["area", "comparison"].includes(board.kind) && board.from >= board.to) return null;
  return board;
}
