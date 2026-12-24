// Turns the question bank's plain notation (س^٢ ، √(..) ، a/b ، { .. ؛ .. })
// into the quiz markup that src/pages/Quizzes/mathMarkup.js draws.
const OPEN = "([", CLOSE = ")]";
const operator = /[\s+\-−=×÷،؛؟?:<>≤≥←]/;

function closing(s, i) { // index after the bracket that closes s[i]
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (OPEN.includes(s[j])) depth++;
    else if (CLOSE.includes(s[j]) && !--depth) return j + 1;
  }
  return -1;
}
function opening(s, i) { // index of the bracket that opens s[i]
  let depth = 0;
  for (let j = i; j >= 0; j--) {
    if (CLOSE.includes(s[j])) depth++;
    else if (OPEN.includes(s[j]) && !--depth) return j;
  }
  return -1;
}
// The number, letter or bracket right after ^ _ or √.
function argument(s, i) {
  if (s[i] === "(") { const end = closing(s, i); return [s.slice(i + 1, end - 1), end]; }
  const m = s.slice(i).match(/^(هـ|جـ|[٠-٩]+(?:,[٠-٩]+)?|\p{L}|\+|-)/u);
  return m ? [m[0], i + m[0].length] : null;
}
function numeratorStart(s, slash) {
  let i = slash;
  while (i > 0) {
    const c = s[i - 1];
    if (c === ")" || (c === "]" && i === slash)) { const o = opening(s, i - 1); if (o < 0) break; i = o; }
    else if (c === "∣" && i === slash) i = s.lastIndexOf("∣", i - 2);
    else if (operator.test(c) || "([{∣".includes(c)) break;
    else i--;
  }
  if (s.slice(0, i).endsWith("لوهـ ")) i -= 5;
  return i;
}
function denominatorEnd(s, from) {
  let i = from;
  if (s[i] === "∣") return s.indexOf("∣", i + 1) + 1;
  while (i < s.length) {
    const c = s[i];
    if (c === "(" || (c === "[" && i === from)) { const e = closing(s, i); if (e < 0) break; i = e; }
    else if (operator.test(c) || ")][}∣.".includes(c)) break;
    else i++;
  }
  return i;
}
const unwrap = (s) => (s[0] === "(" && closing(s, 0) === s.length ? s.slice(1, -1) : s);

// Units (م/ث^٢) and «قيمة/ قيم» keep their slash.
function isFraction(s, i) {
  if (!s[i + 1] || /\s/.test(s[i + 1]) || /\p{L}{6,}$/u.test(s.slice(0, i))) return false;
  return !(/(^|[^\p{L}])م$/u.test(s.slice(0, i)) && /^[ثد]([^\p{L}]|$)/u.test(s.slice(i + 1)));
}

function inline(s) {
  let out = "";
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === "^" || c === "_") {
      const a = argument(s, i + 1);
      if (a) { out += `${c}{${inline(a[0])}}`; i = a[1]; continue; }
    }
    if (c === "√" || c === "∛") {
      const a = argument(s, i + 1);
      if (a) { out += `${c}{${inline(a[0])}}`; i = a[1]; continue; }
    }
    if (s.startsWith("لوهـ", i)) { out += "لو_{هـ}"; i += 4; continue; }
    out += c === "-" ? "−" : c;
    i++;
  }
  return out;
}
// Splits off the leftmost fraction, whose parts may hold fractions of their own.
function fractions(s) {
  for (let i = 0; i < s.length; i++) {
    if (OPEN.includes(s[i])) { // a bracket followed by / is a numerator, otherwise look inside it
      const end = closing(s, i);
      if (end > 0 && s[end] === "/" && isFraction(s, end)) { i = end - 1; continue; }
    }
    if (s[i] !== "/" || !isFraction(s, i)) continue;
    let start = numeratorStart(s, i), end = denominatorEnd(s, i + 1);
    if (start === i || end === i + 1) continue;
    let num = unwrap(s.slice(start, i));
    const den = unwrap(s.slice(i + 1, end));
    let before = s.slice(0, start), after = s.slice(end);
    if (/^[٠-٩]+$/.test(num) && /(^|[(\[،=←×]\s*)-$/.test(before)) { num = "-" + num; before = before.slice(0, -1); }
    // (٢/٣)س needs no brackets once the fraction is stacked; ق(٢/٣) and (٢/٣)^٢ do.
    if (before.endsWith("(") && after[0] === ")" && !/[\p{L}′)}]$|\}$/u.test(before.slice(0, -1)) && !/^\)[\^′\ue000-\uf8ff]/.test(after)) {
      before = before.slice(0, -1); after = after.slice(1);
    }
    return [before, [num, den], ...fractions(after)];
  }
  return [s];
}
const hold = (list) => (text) => String.fromCharCode(0xe000 + list.push(text) - 1);
function math(s) {
  const kept = [], keep = hold(kept);
  // Exponents, subscripts and roots first, so a fraction never cuts through one.
  let t = "";
  for (let i = 0; i < s.length;) {
    const a = "^_√∛".includes(s[i]) && argument(s, i + 1);
    if (a) { t += keep(`${s[i]}{${math(a[0])}}`); i = a[1]; } else t += s[i++];
  }
  const text = fractions(t).map((p) => (Array.isArray(p) ? `{${math(p[0])}|${math(p[1])}}` : inline(p))).join("");
  return text.replace(/[\ue000-\uf8ff]/g, (c) => kept[c.charCodeAt(0) - 0xe000] ?? c);
}

export function toMarkup(text) {
  const s = text.replace(/\|/g, "∣").replace(/\s+/g, " ").trim();
  return s.split(/(\{[^{}]*\})/).map((part) => (part[0] === "{"
    ? `{؛${part.slice(1, -1).split("؛").map((line) => math(line.trim())).join("؛")}}`
    : math(part))).join("");
}
