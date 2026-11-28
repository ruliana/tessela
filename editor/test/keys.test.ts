import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { type Binding, type KeyContext, keyParts, shortcuts } from "../src/shared/keys";

const CONTEXTS: KeyContext[] = ["editing", "selecting", "find"];

describe("how a key is written for the person", () => {
  it("spells the modifiers of the platform, in one order", () => {
    expect(keyParts("Mod-Shift-g", "linux")).toEqual(["Ctrl", "Shift", "G"]);
    expect(keyParts("Shift-Mod-g", "win")).toEqual(["Ctrl", "Shift", "G"]);
    expect(keyParts("Mod-Alt-ArrowUp", "linux")).toEqual(["Ctrl", "Alt", "↑"]);
    expect(keyParts("Mod-Shift-g", "mac")).toEqual(["⇧", "⌘", "G"]);
    expect(keyParts("Alt-Enter", "mac")).toEqual(["⌥", "Enter"]);
  });

  it("names the keys that have no letter", () => {
    expect(keyParts("Escape", "linux")).toEqual(["Esc"]);
    expect(keyParts(" ", "linux")).toEqual(["Space"]);
    expect(keyParts("Space", "linux")).toEqual(["Space"]);
    expect(keyParts("Mod--", "linux")).toEqual(["Ctrl", "-"]);
    expect(keyParts("Backspace", "linux")).toEqual(["Backspace"]);
    expect(keyParts("ArrowLeft", "linux")).toEqual(["←"]);
  });
});

describe("the shortcuts of a context, read from the keymaps", () => {
  const layers: Binding[][] = [
    [
      { key: "Escape", help: { editing: "Select the block", selecting: "Select more" } },
      { key: "Mod-b", help: { editing: { label: "Bold", group: "Format" } } },
    ],
    [
      // Without help a binding is conditional or the editor's own: it is not listed, and does not hide a later one.
      { key: "Escape" },
      { key: "Escape", help: { find: "Close the find box" }, scope: "editor search-panel" },
      { key: "Mod-g", help: { editing: { label: "Next match", shift: "Previous match" }, find: { label: "Next match", shift: "Previous match" } }, shift: () => true, scope: "editor search-panel" },
      { key: "Enter", help: { find: "Next match" }, scope: "search-panel" },
      { key: "Mod-b", help: { editing: "Bold again" } },
    ],
  ];

  it("lists each context's own keys", () => {
    const editing = shortcuts(layers, "editing", "linux");
    expect(editing.map((s) => [s.keys.join("+"), s.label])).toEqual([
      ["Esc", "Select the block"],
      ["Ctrl+B", "Bold"],
      ["Ctrl+G", "Next match"],
      ["Ctrl+Shift+G", "Previous match"],
    ]);
    expect(shortcuts(layers, "selecting", "linux").map((s) => s.label)).toEqual(["Select more"]);
  });

  it("takes the find box's keys from the bindings of its scope, and the editor's from the editor's", () => {
    const find = shortcuts(layers, "find", "linux").map((s) => [s.keys.join("+"), s.label]);
    expect(find).toEqual([
      ["Esc", "Close the find box"],
      ["Ctrl+G", "Next match"],
      ["Ctrl+Shift+G", "Previous match"],
      ["Enter", "Next match"],
    ]);
    expect(shortcuts(layers, "editing", "linux").some((s) => s.label === "Close the find box")).toBe(false);
    expect(shortcuts(layers, "editing", "linux").some((s) => s.keys.join("") === "Enter")).toBe(false);
  });

  it("the first described binding of a key wins, as it does when the key is pressed", () => {
    expect(shortcuts(layers, "editing", "linux").filter((s) => s.keys.join("+") === "Ctrl+B").map((s) => s.label)).toEqual(["Bold"]);
  });

  it("carries the group, and the platform's own spelling of a key", () => {
    expect(shortcuts(layers, "editing", "linux").find((s) => s.label === "Bold")?.group).toBe("Format");
    const mac = shortcuts([[{ key: "Mod-Alt-p", mac: "Cmd-Ctrl-p", help: { editing: "Peek" } }]], "editing", "mac");
    expect(mac[0]?.keys).toEqual(["⌃", "⌘", "P"]);
  });

  it("is made only of the bindings that say they have something to show, whatever the keymaps hold", () => {
    const key = fc.constantFrom("Escape", "Enter", "Mod-b", "Mod-Shift-g", "Alt-ArrowUp", "Tab", " ");
    const entry = fc.oneof(fc.string({ minLength: 1, maxLength: 12 }), fc.record({ label: fc.string({ minLength: 1, maxLength: 12 }), shift: fc.option(fc.string({ minLength: 1, maxLength: 12 }), { nil: undefined }) }));
    const help = fc.record({ editing: fc.option(entry, { nil: undefined }), selecting: fc.option(entry, { nil: undefined }), find: fc.option(entry, { nil: undefined }) });
    const binding = fc.record({ key, help: fc.option(help, { nil: undefined }), scope: fc.constantFrom(undefined, "editor", "search-panel", "editor search-panel") });
    fc.assert(
      fc.property(fc.array(fc.array(binding, { maxLength: 6 }), { maxLength: 4 }), fc.constantFrom(...CONTEXTS), (all, context) => {
        const list = shortcuts(all as Binding[][], context, "linux");
        // No key is shown twice, and nothing is shown that no binding described for this context.
        const names = list.map((s) => s.keys.join("+"));
        expect(new Set(names).size).toBe(names.length);
        const described = all.flat().filter((b) => b.help?.[context] !== undefined).length;
        expect(list.length).toBeLessThanOrEqual(described * 2);
        for (const s of list) expect(s.label.length).toBeGreaterThan(0);
      }),
    );
  });
});
