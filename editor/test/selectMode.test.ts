// Select mode as the table in `renderer/blockKeys.ts` has it, one key at a time on an editor state, and
// the block selection (`shared/blockSelection.ts`) underneath. The known bugs of the old select mode are
// here as tests of the rules that fix them: Escape and Up/Down that ignored a zoom and a fold, Backspace
// that left blank lines and ended the mode, and Escape that went on to leave focus mode.

import { Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { STAY, cutBlocks, extendTo, respond, typed } from "../src/renderer/blockKeys";
import { blockSelection, selectedBlocks } from "../src/renderer/selectMode";
import { removalRange } from "../src/shared/blockSelection";
import { type Setup, kinds, offsetOf, pageState, picked, press, selectedText, selecting } from "./support/selecting";

const PAGE = ["# Title", "", "Intro", "", "- one", "  - child", "- two", "", "```js", "let a", "", "let b", "```", "", "Last"].join("\n");

describe("Escape", () => {
  it("selects the block at the cursor, and a second Escape takes in what it owns", () => {
    const state = selecting("- a\n- b\n  - c\n- d", 1);
    expect(picked(state)).toEqual([1, 1]);
    expect(selectedText(state)).toBe("- b");
    const both = press(state, "Escape");
    expect(picked(both)).toEqual([1, 2]);
    expect(selectedText(both)).toBe("- b\n  - c");
  });

  it("widens to the parent, the list, the section and the page, and then has nothing left", () => {
    let state = selecting("# One\n\n- a\n  - b\n- c\n\n## Two\n\ntext\n\n# Three\n\nend", 3);
    const seen = [picked(state)!.join("-")];
    for (let reply = respond(state, "Escape"); typeof reply === "object" && reply !== null; reply = respond(state, "Escape")) {
      state = state.update(reply).state;
      seen.push(picked(state)!.join("-"));
    }
    // b; the item a with b in it; the list; the section One (with Two in it); the page.
    expect(seen).toEqual(["3-3", "2-3", "2-4", "0-8", "0-12"]);
    expect(respond(state, "Escape")).toBe(STAY);
  });

  it("stops once for the block, once for the block with its children, and then climbs; a block with no children has one stop", () => {
    const text = "- a\n  - b\n- c";
    const seen = (line: number): string[] => {
      let state = selecting(text, line);
      const out = [picked(state)!.join("-")];
      for (let i = 0; i < 4; i++) out.push(picked((state = press(state, "Escape")))!.join("-"));
      return out;
    };
    expect(seen(0)).toEqual(["0-0", "0-1", "0-2", "0-2", "0-2"]);
    expect(seen(2)).toEqual(["2-2", "0-2", "0-2", "0-2", "0-2"]);
  });

  it("takes a heading as its line, then its section", () => {
    const state = selecting("# H\n\ntext\n\n# J", 0);
    expect(picked(state)).toEqual([0, 0]);
    expect(picked(press(state, "Escape"))).toEqual([0, 2]);
  });

  it("selects nothing in a gap between blocks: the key is not taken", () => {
    const state = pageState("a\n\nb", { at: 2 });
    expect(respond(state, "Escape")).toBeNull();
  });

  it("does not take in the front matter: the page is its blocks", () => {
    const text = "---\ntype: concept\n---\n\nIntro\n\nEnd";
    let state = selecting(text, 4);
    state = press(state, "Escape");
    expect(picked(state)).toEqual([4, 6]);
    expect(respond(state, "Escape")).toBe(STAY);
    expect(respond(pageState(text, { at: 5 }), "Escape")).toBeNull();
  });

  // Known bug: Escape widened past a zoom, to the section and the page outside it.
  it("stops at a zoom: nothing outside it is selected", () => {
    const text = "# A\n\n- one\n  - child\n- two\n\n# B\n\ntext";
    // Zoomed in on the item `one`, lines 2-3.
    const setup: Setup = { zoom: { first: 2, last: 3 } };
    let state = selecting(text, 3, setup);
    expect(picked(state)).toEqual([3, 3]);
    state = press(state, "Escape");
    expect(picked(state)).toEqual([2, 3]);
    expect(respond(state, "Escape")).toBe(STAY);
  });

  it("is the whole zoomed block when the zoom is a section, and not the page around it", () => {
    const text = "# A\n\none\n\n# B\n\ntwo\n\nthree";
    const state = selecting(text, 6, { zoom: { first: 4, last: 8 } });
    expect(picked(state)).toEqual([6, 6]);
    expect(picked(press(state, "Escape"))).toEqual([4, 8]);
    expect(respond(press(state, "Escape"), "Escape")).toBe(STAY);
  });

  // Known bug (0.5.1 feedback): Escape with nothing left to widen asked focus mode to end, so that pressing it
  // again and again left focus mode. It never does, in select mode or out of it.
  it("never leaves focus mode: with nothing to widen it does nothing", () => {
    const whole = press(selecting("a\n\nb", 0), "Escape");
    expect(respond(whole, "Escape")).toBe(STAY);
    expect(picked(whole)).toEqual([0, 2]);
  });
});

describe("Shift+Escape", () => {
  it("gives back what Escape took in, one step at a time, down to the block Escape began on", () => {
    const text = "# One\n\n- a\n  - b\n- c\n\ntext";
    const start = selecting(text, 3);
    let state = start;
    const widened = [picked(state)!.join("-")];
    for (let i = 0; i < 4; i++) widened.push(picked((state = press(state, "Escape")))!.join("-"));
    expect(widened).toEqual(["3-3", "2-3", "2-4", "0-6", "0-6"]);
    const back = [picked(state)!.join("-")];
    for (let i = 0; i < 5; i++) back.push(picked((state = press(state, "Shift-Escape")))!.join("-"));
    expect(back).toEqual(["0-6", "2-4", "2-3", "3-3", "3-3", "3-3"]);
    expect(respond(state, "Shift-Escape")).toBe(STAY);
  });

  it("gives back the children of a block taken in with them, and is not taken while editing", () => {
    const both = press(selecting("- a\n  - b\n- c", 0), "Escape");
    expect(picked(both)).toEqual([0, 1]);
    expect(picked(press(both, "Shift-Escape"))).toEqual([0, 0]);
    expect(respond(pageState("- a"), "Shift-Escape")).toBeNull();
  });
});

describe("Up and Down", () => {
  it("step through every block in the order they are read, children included, a heading as its own line, and stay at the ends", () => {
    let state = selecting(PAGE, 2);
    const seen: string[] = [];
    for (let i = 0; i < 8; i++) {
      seen.push(picked(state)!.join("-"));
      state = press(state, "ArrowDown");
    }
    // A parent is its own text: the child is the next stop.
    expect(seen).toEqual(["2-2", "4-4", "5-5", "6-6", "8-12", "14-14", "14-14", "14-14"]);
    expect(respond(state, "ArrowDown")).toBe(STAY);
    expect(picked(press(selecting(PAGE, 2), "ArrowUp"))).toEqual([0, 0]);
    expect(respond(selecting(PAGE, 0), "ArrowUp")).toBe(STAY);
  });

  // Known bug: Down selected blocks inside a fold, and Up from after it went into it.
  it("skip what a fold hides", () => {
    // The item `one` is folded: its child is hidden, so it is one block with the child in it.
    const folded = { folds: [{ first: 4, last: 5 }] };
    const state = selecting(PAGE, 4, folded);
    expect(picked(state)).toEqual([4, 5]);
    expect(picked(press(state, "ArrowDown"))).toEqual([6, 6]);
    expect(picked(press(selecting(PAGE, 6, folded), "ArrowUp"))).toEqual([4, 5]);
    // Unfolded, Up from `two` goes to the child, and not to its parent with it.
    expect(picked(press(selecting(PAGE, 6), "ArrowUp"))).toEqual([5, 5]);
  });

  it("skip the blocks that a folded heading hides", () => {
    const text = "# A\n\none\n\ntwo\n\n# B\n\nthree";
    const folded = { folds: [{ first: 0, last: 4 }] };
    const state = selecting(text, 0, folded);
    // The heading is selected with the section it hides.
    expect(picked(state)).toEqual([0, 4]);
    expect(picked(press(state, "ArrowDown"))).toEqual([6, 6]);
  });

  // Known bug: Down at the end of a zoom selected the block after it, and Up the one before.
  it("stay inside a zoom", () => {
    const text = "# A\n\none\n\ntwo\n\nthree";
    const zoom = { first: 4, last: 4 };
    const state = selecting(text, 4, { zoom });
    expect(picked(state)).toEqual([4, 4]);
    expect(respond(state, "ArrowDown")).toBe(STAY);
    expect(respond(state, "ArrowUp")).toBe(STAY);
    const wide = selecting(text, 2, { zoom: { first: 0, last: 4 } });
    expect(picked(press(wide, "ArrowDown"))).toEqual([4, 4]);
    expect(respond(press(wide, "ArrowDown"), "ArrowDown")).toBe(STAY);
  });

  it("do nothing while editing: the cursor moves as usual", () => {
    const state = pageState(PAGE);
    expect(respond(state, "ArrowDown")).toBeNull();
    expect(respond(state, "ArrowUp")).toBeNull();
  });

  // Known bug (0.5.1 feedback): Up and Down stopped at the level of the block select mode began on, and Up onto a
  // parent selected it with all its children. Moving always goes to the deepest block, one block at a time.
  it("go to the deepest block, wherever select mode began, and Up never takes in the children of the parent it reaches", () => {
    const text = "- a\n  - b\n    - c\n- d";
    const walk = (from: number, keys: Parameters<typeof press>[1][]): string[] => {
      let state = selecting(text, from);
      return keys.map((key) => picked((state = press(state, key)))!.join("-"));
    };
    // From the top, Down goes in to b and c, then out to d.
    expect(walk(0, ["ArrowDown", "ArrowDown", "ArrowDown"])).toEqual(["1-1", "2-2", "3-3"]);
    // From d, Up goes to c, the deepest, then up through its parents, each as its own text.
    expect(walk(3, ["ArrowUp", "ArrowUp", "ArrowUp"])).toEqual(["2-2", "1-1", "0-0"]);
    // Begun in the middle, it is the same.
    expect(walk(1, ["ArrowDown", "ArrowUp", "ArrowUp"])).toEqual(["2-2", "1-1", "0-0"]);
  });

  it("do not get stuck on a parent that is all there is", () => {
    const state = press(selecting("- a\n  - b", 1), "ArrowUp");
    expect(picked(state)).toEqual([0, 0]);
    expect(picked(press(state, "ArrowDown"))).toEqual([1, 1]);
  });

  it("leave a parent taken in with its children the way Down always does: after them", () => {
    const state = press(selecting("- a\n  - b\n- c", 0), "Escape");
    expect(picked(state)).toEqual([0, 1]);
    expect(picked(press(state, "ArrowDown"))).toEqual([2, 2]);
    expect(picked(press(selecting("- a\n  - b\n- c", 2), "ArrowUp"))).toEqual([1, 1]);
  });
});

describe("Shift+Up and Shift+Down", () => {
  it("take in the next block, and the first step from a heading takes its section", () => {
    expect(picked(press(selecting(PAGE, 2), "Shift-ArrowDown"))).toEqual([2, 6]);
    expect(picked(press(selecting("# H\n\ntext\n\n# J", 0), "Shift-ArrowDown"))).toEqual([0, 2]);
  });

  it("take a whole list in one step, going in, and give it back the same way", () => {
    const state = selecting(PAGE, 2);
    expect(picked(press(state, "Shift-ArrowDown"))).toEqual([2, 6]);
    expect(picked(press(state, "Shift-ArrowDown", "Shift-ArrowUp"))).toEqual([2, 2]);
  });

  it("go on past the list, and from the last child select its parent", () => {
    const page = "- a\n  - b\n  - c\n- d";
    const last = selecting(page, 2);
    expect(picked(last)).toEqual([2, 2]);
    expect(picked(press(last, "Shift-ArrowDown"))).toEqual([0, 2]);
    expect(kinds(press(last, "Shift-ArrowDown"))).toEqual(["item"]);
    // And from the first child, upwards.
    expect(picked(press(selecting(page, 1), "Shift-ArrowUp"))).toEqual([0, 2]);
  });

  it("stay where they are at the edge of the page, and hold the anchor while the head goes either way", () => {
    expect(respond(selecting("a\n\nb", 2), "Shift-ArrowDown")).toBe(STAY);
    const mid = selecting("a\n\nb\n\nc", 2);
    const up = press(mid, "Shift-ArrowUp", "Shift-ArrowUp");
    expect(picked(up)).toEqual([0, 2]);
    // The head is at the top: the text selection runs from the end to the start.
    expect(up.selection.main.anchor).toBe(offsetOf("a\n\nb\n\nc", 2, 1));
    expect(up.selection.main.head).toBe(0);
    expect(picked(press(up, "Shift-ArrowDown"))).toEqual([2, 2]);
  });

  it("do not enter a fold: the selection stops where the blocks are shown", () => {
    const text = "- one\n  - child\n- two";
    const state = selecting(text, 0, { folds: [{ first: 0, last: 1 }] });
    expect(picked(press(state, "Shift-ArrowDown"))).toEqual([0, 2]);
  });
});

describe("leaving select mode", () => {
  it("Enter, Space and Left edit at the start, Right at the end, a character is typed at the start", () => {
    const state = selecting(PAGE, 2);
    // Known bug: Enter added a line below, where it is the same as Right: edit at the end of what is selected.
    const enter = press(state, "Enter");
    expect(picked(enter)).toBeNull();
    expect(enter.doc.toString()).toBe(PAGE);
    expect(enter.selection.main.head).toBe(offsetOf(PAGE, 2, 5));
    for (const key of [" ", "ArrowLeft"] as const) {
      const out = press(state, key);
      expect(picked(out)).toBeNull();
      expect(out.selection.main.head).toBe(offsetOf(PAGE, 2));
      expect(out.doc.toString()).toBe(PAGE);
    }
    expect(press(state, "ArrowRight").selection.main.head).toBe(offsetOf(PAGE, 2, 5));
    const out = state.update(typed(state, "x")!).state;
    expect(out.doc.toString()).toBe(PAGE.replace("Intro", "xIntro"));
    expect(picked(out)).toBeNull();
    expect(typed(pageState(PAGE), "x")).toBeNull();
  });

  it("Shift+Enter opens a line above the selected blocks, and above the cursor while editing, with the cursor in it", () => {
    const state = selecting(PAGE, 4);
    const out = press(state, "Shift-Enter");
    expect(picked(out)).toBeNull();
    expect(out.doc.toString()).toBe(PAGE.replace("- one\n", "- \n- one\n"));
    expect(out.selection.main.head).toBe(offsetOf(PAGE, 4, 2));
    const editing = press(pageState(PAGE, { at: offsetOf(PAGE, 2, 3) }), "Shift-Enter");
    expect(editing.doc.toString()).toBe(PAGE.replace("Intro", "\n\nIntro"));
    expect(editing.selection.main.head).toBe(offsetOf(PAGE, 2));
  });

  it("a click, or anything else that moves the selection or changes the text, goes back to editing", () => {
    const state = selecting(PAGE, 2);
    expect(picked(state.update({ selection: { anchor: 3 } }).state)).toBeNull();
    expect(picked(state.update({ changes: { from: 0, insert: "x" } }).state)).toBeNull();
    expect(picked(state.update({ selection: { anchor: 3 }, effects: [] }).state)).toBeNull();
    // A transaction that does neither keeps the blocks.
    expect(picked(state.update({ scrollIntoView: true }).state)).toEqual([2, 2]);
  });

  it("Escape with nothing left to widen does nothing: select mode stays, as does focus mode", () => {
    const state = press(selecting("a\n\nb", 0), "Escape");
    expect(picked(state)).toEqual([0, 2]);
    expect(respond(state, "Escape")).toBe(STAY);
  });
});

describe("Backspace and Delete", () => {
  // Known bug: the selected text was deleted, leaving the blank lines, and select mode ended.
  it("remove the blocks and the space that went with them, and select the next block", () => {
    for (const key of ["Backspace", "Delete"] as const) {
      const state = press(selecting(PAGE, 2), key);
      expect(state.doc.toString()).toBe(PAGE.replace("Intro\n\n", ""));
      expect(picked(state)).toEqual([2, 2]);
      expect(selectedText(state)).toBe("- one");
    }
  });

  it("select the block before when the last one goes, and keep one gap between the ones left", () => {
    const state = press(selecting(PAGE, 14), "Backspace");
    expect(state.doc.toString()).toBe(PAGE.replace("\n\nLast", ""));
    expect(picked(state)).toEqual([8, 12]);
    const mid = press(selecting("a\n\nb\n\nc", 2), "Backspace");
    expect(mid.doc.toString()).toBe("a\n\nc");
    expect(picked(mid)).toEqual([2, 2]);
  });

  it("take an item out of a list without opening a gap in it, or closing the one after the list", () => {
    const state = press(selecting("- a\n- b\n\ntext", 1), "Backspace");
    expect(state.doc.toString()).toBe("- a\n\ntext");
    expect(picked(state)).toEqual([2, 2]);
    expect(press(selecting("- a\n- b\n- c", 1), "Backspace").doc.toString()).toBe("- a\n- c");
  });

  it("take everything that is selected, and leave select mode when the page is empty", () => {
    const all = press(selecting("a\n\nb", 0), "Escape", "Backspace");
    expect(all.doc.toString()).toBe("");
    expect(picked(all)).toBeNull();
    const withFront = press(selecting("---\ntype: concept\n---\n\na\n\nb", 4), "Escape", "Backspace");
    expect(withFront.doc.toString()).toBe("---\ntype: concept\n---");
    expect(picked(withFront)).toBeNull();
  });

  it("go to the next block that is shown, and are for blocks only while editing is not going on", () => {
    expect(respond(pageState("a\n\nb"), "Backspace")).toBeNull();
    const zoomed = press(selecting("a\n\nb\n\nc", 2, { zoom: { first: 2, last: 2 } }), "Backspace");
    expect(zoomed.doc.toString()).toBe("a\n\nc");
  });

  it("cut takes the blocks as Markdown, and removes them the same way", () => {
    expect(cutBlocks(selecting(PAGE, 4))!.text).toBe("- one");
    const cut = cutBlocks(press(selecting(PAGE, 4), "Escape"))!;
    expect(cut.text).toBe("- one\n  - child");
    expect(cutBlocks(pageState(PAGE))).toBeNull();
  });
});

describe("the other keys of select mode, on the blocks, which stay selected", () => {
  it("Tab nests an item and Shift+Tab takes it out, and the same block is selected", () => {
    const nested = press(selecting("- a\n- b\n- c", 1), "Tab");
    expect(nested.doc.toString()).toBe("- a\n  - b\n- c");
    expect(picked(nested)).toEqual([1, 1]);
    expect(kinds(nested)).toEqual(["item"]);
    const back = press(nested, "Shift-Tab");
    expect(back.doc.toString()).toBe("- a\n- b\n- c");
    expect(picked(back)).toEqual([1, 1]);
  });

  it("Alt+Up and Alt+Down move the blocks, and the blocks are still selected", () => {
    const state = press(selecting("a\n\nb\n\nc", 0), "Shift-ArrowDown", "Alt-ArrowDown");
    expect(state.doc.toString()).toBe("c\n\na\n\nb");
    expect(picked(state)).toEqual([2, 4]);
    expect(selectedText(state)).toBe("a\n\nb");
    expect(respond(selecting("a\n\nb", 0), "Alt-ArrowUp")).toBe(STAY);
  });

  it("Ctrl+D copies the blocks under themselves, and the copy is selected", () => {
    const one = press(selecting("a\n\nb", 0), "Mod-d");
    expect(one.doc.toString()).toBe("a\n\na\n\nb");
    expect(picked(one)).toEqual([2, 2]);
    // What is selected is what is copied: with Escape again the item takes its children along.
    const items = press(selecting("- a\n  - b\n- c", 0), "Escape", "Mod-d");
    expect(items.doc.toString()).toBe("- a\n  - b\n- a\n  - b\n- c");
    expect(picked(items)).toEqual([2, 3]);
    expect(respond(pageState("a"), "Mod-d")).toBeNull();
  });

  it("Ctrl+Enter ticks every selected item, and makes a task of one that is not", () => {
    const state = press(selecting("- [ ] a\n- [x] b\n- c\n\ntext", 0), "Escape", "Mod-Enter");
    expect(state.doc.toString()).toBe("- [x] a\n- [ ] b\n- [ ] c\n\ntext");
    expect(picked(state)).toEqual([0, 2]);
    expect(respond(selecting("para", 0), "Mod-Enter")).toBe(STAY);
    expect(respond(pageState("- a"), "Mod-Enter")).toBeNull();
  });
});

describe("Shift+click", () => {
  it("takes the selection from its anchor to the block clicked, and not to a block that is hidden", () => {
    const state = selecting("a\n\nb\n\nc", 0);
    const to = extendTo(state, offsetOf("a\n\nb\n\nc", 4))!;
    expect(picked(state.update(to).state)).toEqual([0, 4]);
    expect(extendTo(pageState("a"), 0)).toBeNull();
    const folded = selecting("- a\n  - b\n- c", 0, { folds: [{ first: 0, last: 1 }] });
    expect(extendTo(folded, offsetOf("- a\n  - b\n- c", 1, 4))).toBeNull();
  });
});

describe("what is selected", () => {
  it("is exposed to mods as the blocks, in page order, and nothing while editing", () => {
    const state = selecting(PAGE, 4);
    expect(selectedBlocks(state).map((n) => n.startLine)).toEqual([5]);
    expect(selectedBlocks(press(state, "Shift-ArrowDown", "Shift-ArrowDown")).map((n) => n.startLine)).toEqual([5, 7]);
    expect(selectedBlocks(pageState(PAGE))).toEqual([]);
    expect(pageState(PAGE).field(blockSelection)).toBeNull();
  });
});

describe("removing blocks from a page", () => {
  const cut = (text: string, first: number, last = first): string => {
    const doc = Text.of(text.split("\n"));
    const { from, to } = removalRange(doc, first, last);
    return doc.sliceString(0, from) + doc.sliceString(to);
  };

  it("keeps the larger of the two gaps between what is left, and no gap at an end", () => {
    expect(cut("a\n\nb\n\nc", 2)).toBe("a\n\nc");
    expect(cut("a\nb\n\nc", 1)).toBe("a\n\nc");
    expect(cut("a\n\nb\nc", 2)).toBe("a\n\nc");
    expect(cut("a\n\n\nb\n\nc", 3)).toBe("a\n\n\nc");
    expect(cut("a\n\nb", 0)).toBe("b");
    expect(cut("a\n\nb", 2)).toBe("a");
    expect(cut("a\n\nb\n", 2)).toBe("a\n");
    expect(cut("---\nx: 1\n---\n\na", 4)).toBe("---\nx: 1\n---");
    expect(cut("a", 0)).toBe("");
  });
});
