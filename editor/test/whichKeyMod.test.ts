import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { CONTEXT_TITLES, grouped } from "../src/mods/which-key/plan";
import type { Shortcut } from "../src/shared/keys";

const row = (label: string, group = ""): Shortcut => ({ name: label, keys: [label], label, group });

describe("the which-key panel's rows", () => {
  it("sets keys in groups, the ungrouped ones first and each group in the order it was met", () => {
    const groups = grouped([row("a", "Format"), row("b"), row("c", "Blocks"), row("d", "Format"), row("e")]);
    expect(groups.map((g) => [g.name, g.rows.map((r) => r.label)])).toEqual([
      ["", ["b", "e"]],
      ["Format", ["a", "d"]],
      ["Blocks", ["c"]],
    ]);
  });

  it("loses no row and adds none, whatever the groups", () => {
    const shortcut = fc.record({ group: fc.constantFrom("", "A", "B", "C"), label: fc.string({ minLength: 1, maxLength: 5 }) }).map((r) => row(r.label, r.group));
    fc.assert(
      fc.property(fc.array(shortcut, { maxLength: 20 }), (rows) => {
        const out = grouped(rows).flatMap((g) => g.rows);
        expect(out.length).toBe(rows.length);
        const id = (r: Shortcut) => `${r.group}:${r.label}`;
        expect(out.map(id).sort()).toEqual(rows.map(id).sort());
      }),
    );
  });

  it("names the three contexts", () => {
    expect(Object.keys(CONTEXT_TITLES).sort()).toEqual(["editing", "find", "selecting"]);
  });
});
