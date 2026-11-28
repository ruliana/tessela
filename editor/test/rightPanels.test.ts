import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { type PanelState, parse, reconcile, select, toggleStack, visible } from "../src/shared/rightPanels";

const ids = fc.uniqueArray(fc.constantFrom("backlinks", "whichkey", "a", "b", "c", "d"), { minLength: 1, maxLength: 6 });
type Op = { op: "select" | "stack"; at: number };
const ops = fc.array(fc.record({ op: fc.constantFrom<"select" | "stack">("select", "stack"), at: fc.nat(9) }), { maxLength: 12 });

function run(all: string[], list: Op[], from: PanelState = reconcile(all, { tab: null, stacked: [] })): PanelState {
  return list.reduce((s, o) => (o.op === "select" ? select(all, s, all[o.at % all.length]!) : toggleStack(all, s, all[o.at % all.length]!)), from);
}

describe("the right column's panels, as tabs and as a stack", () => {
  it("starts with the first panel as the tab", () => {
    const s = reconcile(["backlinks", "whichkey"], { tab: null, stacked: [] });
    expect(visible(["backlinks", "whichkey"], s)).toEqual(["backlinks"]);
  });

  it("a tab shows one panel at a time, and a stacked panel stays beside it", () => {
    const all = ["backlinks", "whichkey", "outline"];
    let s = reconcile(all, { tab: null, stacked: [] });
    s = select(all, s, "whichkey");
    expect(visible(all, s)).toEqual(["whichkey"]);
    s = toggleStack(all, s, "backlinks");
    expect(visible(all, s)).toEqual(["backlinks", "whichkey"]);
    s = select(all, s, "outline");
    expect(visible(all, s)).toEqual(["backlinks", "outline"]);
    s = toggleStack(all, s, "backlinks");
    expect(visible(all, s)).toEqual(["outline"]);
  });

  it("a panel that is gone leaves the state, and a new one does not take a place", () => {
    const s = reconcile(["a", "c"], { tab: "b", stacked: ["a", "b", "c"] });
    expect(s).toEqual({ tab: "a", stacked: ["a", "c"] });
    expect(visible(["a", "c", "d"], reconcile(["a", "c", "d"], s))).toEqual(["a", "c"]);
  });

  it("reads what was remembered, and shrugs off anything else", () => {
    expect(parse(JSON.parse('{"tab":"x","stacked":["y"]}'))).toEqual({ tab: "x", stacked: ["y"] });
    for (const junk of [null, 3, "x", [], { tab: 4, stacked: "no" }, { stacked: [1, "ok", null] }]) {
      const s = parse(junk);
      expect(typeof s.tab === "string" || s.tab === null).toBe(true);
      expect(s.stacked.every((x) => typeof x === "string")).toBe(true);
    }
  });

  it("whatever is done, something is shown, once each, in the panels' order", () => {
    fc.assert(
      fc.property(ids, ops, (all, list) => {
        const shown = visible(all, run(all, list));
        expect(shown.length).toBeGreaterThan(0);
        expect(shown).toEqual(all.filter((id) => shown.includes(id)));
      }),
    );
  });

  it("selecting a panel shows it and no other panel that is not stacked", () => {
    fc.assert(
      fc.property(ids, ops, fc.nat(9), (all, list, at) => {
        const before = run(all, list);
        const id = all[at % all.length]!;
        const after = select(all, before, id);
        expect(visible(all, after)).toEqual(all.filter((x) => x === id || before.stacked.includes(x)));
      }),
    );
  });

  it("stacking twice is as if nothing was done", () => {
    fc.assert(
      fc.property(ids, ops, fc.nat(9), (all, list, at) => {
        const before = run(all, list);
        const id = all[at % all.length]!;
        expect(toggleStack(all, toggleStack(all, before, id), id)).toEqual(before);
      }),
    );
  });

  it("a state kept and read again shows the same panels", () => {
    fc.assert(
      fc.property(ids, ops, (all, list) => {
        const s = run(all, list);
        expect(visible(all, reconcile(all, parse(JSON.parse(JSON.stringify(s)))))).toEqual(visible(all, s));
      }),
    );
  });
});
