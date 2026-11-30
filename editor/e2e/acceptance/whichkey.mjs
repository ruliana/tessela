// The which-key mod (bundled, mods/which-key): a panel in the right column that lists the shortcuts of
// the context the keyboard is in (editing, blocks selected, the find box), read from the editor's live
// keymaps, and the right column's tabs and stack that it needs. Nothing here spells a binding that
// the editor's own keymaps decide: the tests ask the window what a key does and compare.

import assert from "node:assert/strict";
import { front, suite } from "../harness.mjs";

// Pages that mention wk-one make its backlinks long, as they are in a real bundle.
const files = () => ({
  "wk-one.md": `${front()}# One\n\nFirst paragraph.\n\nSecond paragraph.\n`,
  "wk-two.md": `${front()}# Two\n\nSome text.\n`,
  ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`wk-mention-${i}.md`, `${front()}# Mention ${i}\n\nSee [One](wk-one.md) for the first thing, number ${i}.\n`])),
});

// A mod with a key of its own: it must show up in the panel with no change to the panel.
const MOD = `export default function (ctx) {
  ctx.commands.add({ id: "wktest.shout", label: "Shout the line", keys: "Mod-Alt-j", run: () => {} });
}`;

const tab = (id) => `#backlinks .right-tab[data-panel="${id}"]`;
const panel = (id) => `#backlinks .right-panel[data-panel="${id}"]`;
const rows = (s) => s.win.$$eval("#whichkey .wk-list .wk-row", (els) => els.map((r) => ({ keys: [...r.querySelectorAll("kbd")].map((k) => k.textContent).join("+"), label: r.querySelector(".wk-label")?.textContent ?? "" })));
const heading = (s) => s.win.textContent("#whichkey .wk-context");
const labelOf = (list, keys) => list.find((r) => r.keys === keys)?.label;

async function showKeys(s) {
  await s.win.click(tab("whichkey"));
  await s.win.waitForSelector("#whichkey .wk-row");
}

async function waitHeading(s, text) {
  await s.win.waitForFunction((t) => document.querySelector("#whichkey .wk-context")?.textContent === t, text);
}

suite("Which-key mod and the right column's tabs", files, (test) => {
  test("the right column has a tab for the backlinks and one for the keys, and shows one at a time", async (s) => {
    await s.open("wk-one");
    assert.deepEqual(await s.texts("#backlinks .right-tab .right-tab-name"), ["Backlinks", "Keys"]);
    assert.equal(await s.win.getAttribute(tab("backlinks"), "aria-selected"), "true");
    assert.equal(await s.win.isVisible(panel("backlinks")), true);
    assert.equal(await s.win.isVisible(panel("whichkey")), false);
    await s.win.click(tab("whichkey"));
    assert.equal(await s.win.getAttribute(tab("whichkey"), "aria-selected"), "true");
    assert.equal(await s.win.isVisible(panel("whichkey")), true);
    assert.equal(await s.win.isVisible(panel("backlinks")), false);
    await s.win.click(tab("backlinks"));
    assert.equal(await s.win.isVisible(panel("backlinks")), true);
    assert.equal(await s.win.isVisible(panel("whichkey")), false);
  });

  test("a panel can be pinned to stay beside the tab, and the choice is there after a restart", async (s) => {
    await s.open("wk-one");
    await s.win.click(`#backlinks .right-pin[data-panel="whichkey"]`);
    assert.equal(await s.win.getAttribute(`#backlinks .right-pin[data-panel="whichkey"]`, "aria-pressed"), "true");
    assert.equal(await s.win.isVisible(panel("backlinks")), true);
    assert.equal(await s.win.isVisible(panel("whichkey")), true, "stacked under the tab");
    const order = await s.win.evaluate(() => [...document.querySelectorAll("#backlinks .right-panel:not([hidden])")].map((p) => p.getAttribute("data-panel")));
    assert.deepEqual(order, ["backlinks", "whichkey"]);
    await s.win.reload();
    await s.win.waitForSelector(".cm-content");
    assert.equal(await s.win.isVisible(panel("whichkey")), true);
    assert.equal(await s.win.isVisible(panel("backlinks")), true);
    await s.win.click(`#backlinks .right-pin[data-panel="whichkey"]`);
    assert.equal(await s.win.isVisible(panel("whichkey")), false, "unpinned, it is only the tab it was");
  });

  test("with the backlinks pinned, the keys tab still shows the keys, in view and named", async (s) => {
    await s.open("wk-one");
    await s.win.waitForSelector("#backlinks .hit");
    await s.win.click(`#backlinks .right-pin[data-panel="backlinks"]`);
    assert.equal(await s.win.getAttribute(`#backlinks .right-pin[data-panel="backlinks"]`, "aria-pressed"), "true");
    await s.win.click(tab("whichkey"));
    await s.win.waitForSelector("#whichkey .wk-row");
    // Both panels are shown, and the long backlinks do not push the keys out of the column's view.
    const inView = await s.win.evaluate(() => {
      const column = document.querySelector("#backlinks").getBoundingClientRect();
      const row = document.querySelector("#whichkey .wk-context").getBoundingClientRect();
      return row.top >= column.top && row.bottom <= column.bottom;
    });
    assert.equal(inView, true, "the keys panel is in view");
    // With two panels shown, each says what it is: the keys are not mistaken for a part of the backlinks.
    assert.deepEqual(await s.texts("#backlinks .right-panel:not([hidden]) > .right-panel-name"), ["Backlinks", "Keys"]);
    // The pin is an icon, not a word, and it changes with the state; the symbol font it is set in is loaded.
    const pin = `#backlinks .right-pin[data-panel="backlinks"]`;
    const glyph = () => s.win.textContent(`${pin} .icon`);
    const pinned = await glyph();
    assert.equal((await s.win.textContent(pin)).trim(), pinned, "the button holds the icon and no words");
    assert.equal(await s.win.evaluate(async (c) => (await document.fonts.load('16px "Symbols Nerd Font Mono"', c)).length, pinned), 1, "the symbol font is bundled and loads");
    await s.win.click(pin);
    assert.notEqual(await glyph(), pinned, "an unpinned panel has another icon");
  });

  test("while editing it lists the editing shortcuts, with the keys as the keyboard has them", async (s) => {
    await s.open("wk-one");
    await showKeys(s);
    await waitHeading(s, "Editing");
    const list = await rows(s);
    assert.ok(list.length > 5, JSON.stringify(list));
    assert.ok(labelOf(list, "Ctrl+B"), "bold is there");
    assert.ok(labelOf(list, "Esc"), "Esc selects the block");
    assert.ok(labelOf(list, "Ctrl+F"), "find is there");
    assert.equal(list.filter((r) => r.keys === "Esc").length, 1, "a key is listed once");
  });

  test("a key does what the panel says: Ctrl+B is listed as bold and makes the selection bold", async (s) => {
    await s.open("wk-one");
    await showKeys(s);
    assert.match(labelOf(await rows(s), "Ctrl+B") ?? "", /bold/i);
    await s.win.click(".cm-content");
    await s.key("Control+a");
    await s.key("Control+b");
    assert.match(await s.doc(), /\*\*/);
  });

  test("in select mode it lists the keys of select mode, and goes back to editing's when it ends", async (s) => {
    await s.open("wk-one");
    await showKeys(s);
    await waitHeading(s, "Editing");
    const editing = await rows(s);
    await s.win.click(".cm-line:has-text('First paragraph')");
    await s.key("Escape");
    await waitHeading(s, "Blocks selected");
    const selecting = await rows(s);
    assert.notDeepEqual(selecting, editing);
    // The keys select mode takes are in the panel because the keymap has them, whatever they are today.
    for (const k of ["↑", "↓", "Backspace", "Tab"]) assert.ok(labelOf(selecting, k), `${k} in ${JSON.stringify(selecting)}`);
    assert.equal(labelOf(selecting, "Ctrl+B"), undefined, "typing keys are not select mode's");
    await s.key("ArrowRight");
    await waitHeading(s, "Editing");
    assert.deepEqual(await rows(s), editing);
  });

  test("in the find box it lists the find box's keys, and goes back when the box closes", async (s) => {
    await s.open("wk-one");
    await showKeys(s);
    await s.win.click(".cm-content");
    await s.key("Control+f");
    await s.win.waitForSelector(".cm-search input[name=search]");
    await waitHeading(s, "Find box");
    const list = await rows(s);
    assert.ok(labelOf(list, "Enter"), JSON.stringify(list));
    assert.ok(labelOf(list, "Shift+Enter"), JSON.stringify(list));
    assert.ok(labelOf(list, "Esc"), JSON.stringify(list));
    assert.match(labelOf(list, "Enter"), /next/i);
    assert.match(labelOf(list, "Shift+Enter"), /previous/i);
    // The keys do what they are listed as: type, Enter goes to the next match.
    await s.type("paragraph");
    await s.key("Enter");
    assert.equal(await s.selected(), "paragraph");
    await s.key("Escape");
    await waitHeading(s, "Editing");
  });

  test("the palette's command shows the panel, opening the right column if it was folded away", async (s) => {
    await s.open("wk-one");
    await s.key("Control+Shift+Backslash");
    assert.equal(await s.win.isHidden("#backlinks"), true);
    await s.key("Control+k");
    await s.win.waitForSelector("#palette");
    await s.type("Show the shortcuts");
    await s.key("Enter");
    await s.win.waitForSelector("#backlinks", { state: "visible" });
    assert.equal(await s.win.isVisible(panel("whichkey")), true);
    assert.equal(await s.win.getAttribute(tab("whichkey"), "aria-selected"), "true");
  });

  test("the keys that work everywhere are listed in every context", async (s) => {
    await s.open("wk-one");
    await showKeys(s);
    const anywhere = async () => await s.texts("#whichkey .wk-anywhere .wk-label");
    const before = await anywhere();
    assert.ok(before.length > 0, "the palette's own shortcuts are listed");
    await s.win.click(".cm-line:has-text('First paragraph')");
    await s.key("Escape");
    await waitHeading(s, "Blocks selected");
    assert.deepEqual(await anywhere(), before);
  });
});

suite("Which-key mod: keys that other mods give", files, (test) => {
  test("a key a mod gives is listed with its label, without the panel knowing the mod", async (s) => {
    await s.open("wk-two");
    await showKeys(s);
    assert.equal(labelOf(await rows(s), "Ctrl+Alt+J"), "Shout the line");
  });
}, { mods: { wktest: MOD } });
