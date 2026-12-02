// The `:` emoji menu: standard Unicode emoji by shortcode, as in Slack. No custom emoji.

import { EMOJI_DATA } from "./emojiData";

export interface Emoji {
  char: string;
  /** Shortcodes, the first is the one shown. */
  names: string[];
  /** Other words that find it. */
  tags: string[];
}

export const EMOJI: Emoji[] = EMOJI_DATA.map(([char, names, tags]) => ({
  char,
  names: names.split(" "),
  tags: tags === "" ? [] : tags.split(" "),
}));

/** What is shown right after a bare `:`, before anything is typed. */
const POPULAR = ["smile", "+1", "heart", "tada", "joy", "fire", "eyes", "pray", "rocket", "white_check_mark", "thinking", "100"];

export interface EmojiTrigger {
  /** Offset of the `:` in the text before the cursor. */
  start: number;
  /** What was typed after it. */
  query: string;
}

const TRIGGER = /(?:^|\s):([a-zA-Z0-9_+-]*)$/;

/**
 * Whether the text before the cursor ends in `:` and a few letters, with the `:` at the start of the
 * line or after a space. `key: value`, `10:30` and `https://x` have a character in front of their
 * colon, and a colon followed by a space ends the query, so none of them opens the menu.
 */
export function emojiTrigger(before: string): EmojiTrigger | null {
  const m = TRIGGER.exec(before);
  if (!m) return null;
  const query = m[1] ?? "";
  return { start: before.length - query.length - 1, query };
}

const byName = new Map<string, Emoji>();
for (const e of EMOJI) for (const n of e.names) byName.set(n, e);

/** The emoji with this exact shortcode. */
export function emojiNamed(name: string): Emoji | undefined {
  return byName.get(name);
}

/** The emoji for a typed query: exact name, then name prefix, name substring, then tags. At most `limit`. */
export function matchEmoji(query: string, limit = 12, all: Emoji[] = EMOJI): Emoji[] {
  const q = query.toLowerCase();
  if (q === "") return POPULAR.map((n) => byName.get(n)).filter((e): e is Emoji => e !== undefined).slice(0, limit);
  const rank = (e: Emoji): number => {
    if (e.names.includes(q)) return 0;
    if (e.names.some((n) => n.startsWith(q))) return 1;
    if (e.names.some((n) => n.includes(q))) return 2;
    if (e.tags.some((t) => t.startsWith(q))) return 3;
    return 4;
  };
  const found: { e: Emoji; r: number; i: number }[] = [];
  all.forEach((e, i) => {
    const r = rank(e);
    if (r < 4) found.push({ e, r, i });
  });
  found.sort((a, b) => a.r - b.r || a.i - b.i);
  return found.slice(0, limit).map((f) => f.e);
}
