// Where the keyboard is, and what the editor's real keymaps say each key does there: the which-key panel
// reads both from the state, so they are checked on an editor state with the keymaps the window has.

import { keymap } from "@codemirror/view";
import { describe, expect, it } from "vitest";

import { KEYS, blockKeymap, respond } from "../src/renderer/blockKeys";
import { findBox } from "../src/renderer/findPanel";
import { formatting } from "../src/renderer/formatKeys";
import { keyContext } from "../src/renderer/keyHelp";
import { focusEffect, revealPolicy } from "../src/renderer/reveal";
import { type KeyContext, shortcuts } from "../src/shared/keys";
import { pageState, press } from "./support/selecting";

const PAGE = "# Title\n\nFirst paragraph.\n\n- one\n  - two\n";
const EXTENSIONS = [revealPolicy(), blockKeymap, formatting, findBox()];

const editing = () => pageState(PAGE, { at: 12, extensions: EXTENSIONS }).update({ effects: focusEffect(true) }).state;
const list = (state: ReturnType<typeof editing>, context: KeyContext) => shortcuts(state.facet(keymap), context, "linux");

describe("the context of the keyboard", () => {
  it("is nothing while the editor does not have it, editing with it, and selecting once blocks are selected", () => {
    const blurred = pageState(PAGE, { at: 12, extensions: EXTENSIONS });
    expect(keyContext(blurred)).toBeNull();
    expect(keyContext(editing())).toBe("editing");
    expect(keyContext(press(editing(), "Escape"))).toBe("selecting");
  });

  it("goes back to editing when select mode is left", () => {
    expect(keyContext(press(editing(), "Escape", "ArrowRight"))).toBe("editing");
  });
});

describe("what the keymaps say", () => {
  it("every key that does something in a mode is listed for that mode, whatever the table binds today", () => {
    const state = editing();
    const selecting = press(state, "Escape");
    for (const [mode, at] of [["editing", state], ["selecting", selecting]] as const) {
      const listed = new Set(list(at, mode).map((s) => s.name));
      const missing = KEYS.filter((k) => respond(at, k) !== null && !listed.has(k));
      expect(missing, `${mode}: keys that act but are not listed`).toEqual([]);
    }
  });

  it("lists nothing for a key in a mode where the table leaves it to the editor", () => {
    const names = (mode: KeyContext) => list(editing(), mode).map((s) => s.name);
    // Backspace and the arrows are CodeMirror's while editing.
    for (const k of ["Backspace", "ArrowUp", "ArrowLeft", "Enter"]) expect(names("editing")).not.toContain(k);
    expect(names("selecting")).toEqual(expect.arrayContaining(["ArrowUp", "ArrowDown", "Backspace", "Tab"]));
  });

  it("lists the formatting keys for editing and not for select mode, and the find keys for the find box", () => {
    const state = editing();
    expect(list(state, "editing").find((s) => s.name === "Mod-b")?.label).toBe("Bold");
    expect(list(state, "selecting").some((s) => s.name === "Mod-b")).toBe(false);
    const find = list(state, "find");
    expect(find.find((s) => s.name === "Enter")?.label).toMatch(/next match/i);
    expect(find.find((s) => s.name === "Shift-Enter")?.label).toMatch(/previous match/i);
    expect(find.find((s) => s.name === "Escape")?.label).toMatch(/close/i);
    // The keys of the editor are not the find box's.
    expect(find.some((s) => s.name === "Mod-b" || s.name === "ArrowUp")).toBe(false);
  });
});
