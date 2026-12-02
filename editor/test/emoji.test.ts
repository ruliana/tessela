import { CompletionContext } from "@codemirror/autocomplete";
import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { emojiSource } from "../src/renderer/emoji";
import { pageLanguage } from "../src/renderer/pageModelField";
import { EMOJI, emojiTrigger, matchEmoji } from "../src/shared/emoji";

const query = fc.stringMatching(/^[a-z0-9_+-]{0,8}$/);

describe("emoji trigger", () => {
  it("opens for a colon at the start of the line or after a space", () => {
    expect(emojiTrigger(":smi")).toEqual({ start: 0, query: "smi" });
    expect(emojiTrigger("good job :ta")).toEqual({ start: 9, query: "ta" });
    expect(emojiTrigger("- :")).toEqual({ start: 2, query: "" });
    expect(emojiTrigger("a\t:+1")).toEqual({ start: 2, query: "+1" });
  });

  it("stays shut for other colons", () => {
    for (const text of ["key: value", "at 10:30", "https://example.org", "http:", "a:b", "::smile", "foo: ", "x :) ", ": hi", "note:"]) {
      expect(emojiTrigger(text), text).toBeNull();
    }
  });

  it("holds for any query typed after a colon that follows a space or the line start", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 12 }).filter((s) => !s.includes(":")), fc.constantFrom("", " "), query, (head, gap, q) => {
        const lead = head.endsWith(" ") || head === "" ? head : `${head} `;
        const line = `${lead}${gap}:${q}`;
        const t = emojiTrigger(line);
        expect(t).toEqual({ start: line.length - q.length - 1, query: q });
      }),
    );
  });

  it("never opens when the colon has a word character in front of it", () => {
    fc.assert(fc.property(fc.stringMatching(/^[^\s:]{1,8}$/), query, (word, q) => {
        expect(emojiTrigger(`${word}:${q}`)).toBeNull();
      }),
    );
  });
});

describe("emoji matching", () => {
  it("has the standard set, with every popular shortcode in it", () => {
    expect(EMOJI.length).toBeGreaterThan(1500);
    expect(matchEmoji("").length).toBe(12);
  });

  it("has unique shortcodes and a character each", () => {
    const names = EMOJI.flatMap((e) => e.names);
    expect(new Set(names).size).toBe(names.length);
    expect(EMOJI.every((e) => e.char !== "" && e.names.every((n) => /^[a-z0-9_+-]+$/.test(n)))).toBe(true);
  });

  it("finds by shortcode, exact name first, then prefix, then inside the name, then a search word", () => {
    expect(matchEmoji("smile")[0]!.char).toBe("😄");
    expect(matchEmoji("thumbsup")[0]!.char).toBe("👍");
    expect(matchEmoji("+1")[0]!.char).toBe("👍");
    const names = matchEmoji("heart", 50).map((e) => e.names[0]!);
    expect(names[0]!).toBe("heart");
    expect(names.indexOf("heart_eyes")).toBeLessThan(names.indexOf("broken_heart"));
    expect(matchEmoji("hooray").map((e) => e.names[0]!)).toContain("tada");
  });

  it("offers popular emoji before anything is typed", () => {
    expect(matchEmoji("").length).toBeGreaterThan(0);
  });

  it("is case-insensitive, limited, and only returns what matches", () => {
    fc.assert(
      fc.property(query, fc.integer({ min: 1, max: 20 }), (q, limit) => {
        const found = matchEmoji(q, limit);
        expect(found.length).toBeLessThanOrEqual(limit);
        expect(matchEmoji(q.toUpperCase(), limit)).toEqual(found);
        if (q !== "") for (const e of found) expect([...e.names, ...e.tags].some((w) => w.includes(q))).toBe(true);
      }),
    );
  });
});

describe("emoji source", () => {
  const at = (doc: string, pos = doc.length) => {
    const state = EditorState.create({ doc, extensions: [pageLanguage()] });
    ensureSyntaxTree(state, state.doc.length, 1000);
    return emojiSource(new CompletionContext(state, pos, true));
  };

  it("offers emoji from the colon, and replaces `:word` with the character", () => {
    const result = at("well done :tad")!;
    expect(result.from).toBe(10);
    expect(result.options[0]!.label).toBe(":tada:");
  });

  it("offers nothing in code or for a colon in the middle of a word", () => {
    expect(at("```\n:smile")).toBeNull();
    expect(at("`x :smile` y", 9)).toBeNull();
    expect(at("title: smile")).toBeNull();
    expect(at("at 10:30")).toBeNull();
    expect(at(":qqqzzzxx")).toBeNull();
  });
});
