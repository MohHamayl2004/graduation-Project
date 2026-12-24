// Quiz math markup: {num|den} is a fraction (nesting allowed), _{x} a subscript,
// ^{x} a superscript, √{x} and ∛{x} roots, {؛a؛b} the lines of a piecewise function.
const marks = { _: "sub", "^": "sup", "√": "root", "∛": "cbrt" };

export function parseMath(text) {
  const nodes = [];
  let buffer = "";
  const flush = () => { if (buffer) nodes.push(buffer); buffer = ""; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const mark = text[i + 1] === "{" ? marks[ch] : undefined;
    if (ch !== "{" && !mark) { buffer += ch; continue; }
    const start = mark ? i + 2 : i + 1;
    let depth = 1, j = start, bar = -1;
    const breaks = [];
    for (; j < text.length && depth; j++) {
      if (text[j] === "{") depth++;
      else if (text[j] === "}") depth--;
      else if (text[j] === "|" && depth === 1 && bar < 0) bar = j;
      else if (text[j] === "؛" && depth === 1) breaks.push(j);
    }
    if (depth) { buffer += ch; continue; } // unbalanced: show as written
    const end = j - 1;
    flush();
    if (mark) nodes.push({ [mark]: parseMath(text.slice(start, end)) });
    else if (breaks[0] === start) nodes.push({ cases: breaks.map((b, k) => parseMath(text.slice(b + 1, breaks[k + 1] ?? end))) });
    else if (bar > 0) nodes.push({ num: parseMath(text.slice(start, bar)), den: parseMath(text.slice(bar + 1, end)) });
    else nodes.push(...parseMath(text.slice(start, end)));
    i = end;
  }
  flush();
  return nodes;
}
