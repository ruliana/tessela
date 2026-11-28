// JSON with comments, for the config folder's settings.json: `//` and `/* */` comments and trailing commas are
// allowed. `setJsonc` changes one value by editing the text, so the comments around it survive.

type Kind = "{" | "}" | "[" | "]" | ":" | "," | "str" | "lit";
interface Tok {
  kind: Kind;
  start: number;
  end: number;
}

/** The tokens of `text`, comments and white space left out. */
function tokens(text: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i] as string;
    if (/\s/.test(c)) i++;
    else if (c === "/" && text[i + 1] === "/") while (i < text.length && text[i] !== "\n") i++;
    else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) throw new Error("a comment is never closed");
      i = end + 2;
    } else if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      if (j >= text.length) throw new Error("a string is never closed");
      out.push({ kind: "str", start: i, end: j + 1 });
      i = j + 1;
    } else if ("{}[]:,".includes(c)) {
      out.push({ kind: c as Kind, start: i, end: i + 1 });
      i++;
    } else {
      let j = i + 1;
      while (j < text.length && !/[\s{}[\]:,"/]/.test(text[j] as string)) j++;
      out.push({ kind: "lit", start: i, end: j });
      i = j;
    }
  }
  return out;
}

/** The value in `text`; throws when it is not JSON once comments and trailing commas are taken out. */
export function parseJsonc(text: string): unknown {
  const toks = tokens(text);
  const parts: string[] = [];
  toks.forEach((t, i) => {
    const next = toks[i + 1]?.kind;
    if (t.kind === "," && (next === "}" || next === "]")) return;
    parts.push(text.slice(t.start, t.end));
  });
  return JSON.parse(parts.join(" "));
}

/** The index of the token that closes the `{` or `[` at `open`. */
function closeOf(toks: Tok[], open: number): number {
  let depth = 0;
  for (let i = open; i < toks.length; i++) {
    const k = (toks[i] as Tok).kind;
    if (k === "{" || k === "[") depth++;
    else if ((k === "}" || k === "]") && --depth === 0) return i;
  }
  throw new Error("unbalanced brackets");
}

interface Prop {
  key: string;
  /** Token indexes of the value's first and last token. */
  from: number;
  to: number;
}

/** The properties of the object whose `{` is token `open`. */
function props(text: string, toks: Tok[], open: number): Prop[] {
  const out: Prop[] = [];
  const close = closeOf(toks, open);
  let i = open + 1;
  while (i < close) {
    const key = toks[i] as Tok;
    const from = i + 2;
    const first = toks[from] as Tok;
    const to = first.kind === "{" || first.kind === "[" ? closeOf(toks, from) : from;
    out.push({ key: JSON.parse(text.slice(key.start, key.end)) as string, from, to });
    i = to + 1;
    if ((toks[i] as Tok).kind === ",") i++;
  }
  return out;
}

const nested = (path: string[], value: unknown): unknown => path.reduceRight<unknown>((v, key) => ({ [key]: v }), value);

function splice(text: string, from: number, to: number, insert: string): string {
  return text.slice(0, from) + insert + text.slice(to);
}

function setIn(text: string, toks: Tok[], open: number, path: string[], value: unknown): string {
  const [head, ...rest] = path as [string, ...string[]];
  const found = props(text, toks, open).find((p) => p.key === head);
  if (found) {
    const first = toks[found.from] as Tok;
    if (rest.length > 0 && first.kind === "{") return setIn(text, toks, found.from, rest, value);
    return splice(text, first.start, (toks[found.to] as Tok).end, JSON.stringify(rest.length > 0 ? nested(rest, value) : value));
  }
  // A new property goes in after the last thing in the object, on a line of its own: before the closing
  // brace when that is on a line of its own, else right after the last token.
  const close = closeOf(toks, open);
  const prev = toks[close - 1] as Tok;
  const closeAt = (toks[close] as Tok).start;
  const lineStart = text.lastIndexOf("\n", closeAt) + 1;
  const indent = /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? "";
  const entry = `${JSON.stringify(head)}: ${JSON.stringify(rest.length > 0 ? nested(rest, value) : value)}`;
  const comma = prev.kind === "{" || prev.kind === "," ? "" : ",";
  if (text.slice(lineStart, closeAt).trim() !== "") return splice(text, prev.end, prev.end, `${comma}\n${indent}  ${entry}`);
  return splice(splice(text, lineStart, lineStart, `${indent}  ${entry}\n`), prev.end, prev.end, comma);
}

/**
 * `text` with the value at `path` (keys of nested objects) set to `value`, everything else kept as it is,
 * comments included. Throws when `text` is not an object in JSON with comments.
 */
export function setJsonc(text: string, path: string[], value: unknown): string {
  const parsed = parseJsonc(text);
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
  if (path.length === 0) throw new Error("no path");
  return setIn(text, tokens(text), 0, path, value);
}
