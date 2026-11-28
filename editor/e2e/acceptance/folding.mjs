// Fold and zoom (spec §11): Ctrl+Up folds the block at the cursor, Ctrl+Down opens it, and
// Ctrl+Alt+Right / Left zoom in on a block and out again. A fold is the window's, not the
// page's: the notes on disk never change.

import assert from "node:assert/strict";
import { front, read, suite, write } from "../harness.mjs";

const outline = "- one\n  - under one\n  - more\n- two\n  - under two\n- three";

const folded = (s) => s.win.$$eval(".cm-foldchip", (els) => els.map((e) => e.textContent));
/** Puts the cursor on line `n` (0 is the first) of a body of `total` lines, which the page ends with. */
async function goTo(s, n, total) {
  await s.key("Control+End");
  for (let i = total - 1; i > n; i--) await s.key("ArrowUp");
  await s.key("Home");
}

const shown = (s) => s.texts(".cm-line");

suite("Fold and zoom", () => ({ "other.md": `${front()}Other.\n` }), (test) => {
  test("Ctrl+Up folds the item at the cursor, Ctrl+Down opens it, and the file is untouched", async (s) => {
    await s.openWith("fold-item", outline);
    await goTo(s, 0, 6);
    await s.key("Control+ArrowUp");
    assert.deepEqual(await folded(s), ["… 2 lines"]);
    assert.ok(!(await shown(s)).some((l) => l.includes("under one")), "the lines under it are hidden");
    await s.key("Control+ArrowDown");
    assert.deepEqual(await folded(s), []);
    assert.equal(read(s.bundle, "fold-item.md"), front() + outline, "folding never writes to the page");
  });

  test("on a leaf, Ctrl+Up folds the item around it, and again the one around that", async (s) => {
    await s.openWith("fold-up", "- one\n  - two\n    - three\n- other");
    await goTo(s, 2, 4);
    await s.key("Control+ArrowUp");
    assert.equal((await folded(s)).length, 1);
    await s.key("Control+ArrowUp");
    const lines = await shown(s);
    assert.ok(!lines.some((l) => l.includes("two")), "the item one level up folds as well");
    assert.ok(lines.some((l) => l.startsWith("- one")) && lines.includes("- other"));
  });

  test("a heading folds its section, up to the next heading of its level", async (s) => {
    await s.openWith("fold-heading", "# A\n\ntext a\n\n## A1\n\ntext a1\n\n# B\n\ntext b");
    await goTo(s, 0, 11);
    await s.key("Control+ArrowUp");
    const lines = await shown(s);
    assert.ok(lines.some((l) => l.startsWith("# A")) && lines.includes("# B") && lines.includes("text b"));
    assert.ok(!lines.some((l) => l.includes("text a")));
  });

  test("a click on the chip opens the fold", async (s) => {
    await s.openWith("fold-chip", outline);
    await goTo(s, 0, 6);
    await s.key("Control+ArrowUp");
    await s.win.click(".cm-foldchip");
    assert.deepEqual(await folded(s), []);
  });

  test("the palette folds the page to a level and opens it all again", async (s) => {
    await s.openWith("fold-level", "# A\n\n- x\n  - y\n\n# B\n\n- z");
    await s.key("Control+k");
    await s.type("fold the page to level 1");
    await s.key("Enter");
    assert.equal((await folded(s)).length, 2, "both sections fold");
    await s.key("Control+k");
    await s.type("unfold the whole");
    await s.key("Enter");
    assert.deepEqual(await folded(s), []);
  });

  test("a fold is remembered when the page is left and opened again, and a changed block opens", async (s) => {
    await s.openWith("fold-memory", outline);
    await goTo(s, 0, 6);
    await s.key("Control+ArrowUp");
    await s.win.waitForTimeout(700);
    await s.open("other");
    await s.open("fold-memory");
    assert.deepEqual(await folded(s), ["… 2 lines"]);
    await s.open("other");
    write(s.bundle, "fold-memory.md", front() + outline.replace("- one", "- uno"));
    await s.open("fold-memory");
    assert.deepEqual(await folded(s), [], "the block was rewritten while the page was away");
  });

  test("a fence folds like any block, and a fence that runs starts folded, until it is opened", async (s) => {
    const page = "```js\nlet x;\n```\n\n```mermaid\ngraph TD\n```\n\nafter";
    await s.openWith("fold-fence", page);
    assert.deepEqual(await folded(s), ["… 2 lines"], "only the mermaid fence is folded when the page opens");
    assert.ok((await shown(s)).some((l) => l.includes("let x")) && !(await shown(s)).some((l) => l.includes("graph TD")));
    await s.win.click(".cm-foldchip");
    assert.deepEqual(await folded(s), []);
    await goTo(s, 1, 8);
    await s.key("Control+ArrowUp");
    assert.deepEqual(await folded(s), ["… 2 lines"], "the code fence folds by hand");
    await s.win.waitForTimeout(700);
    await s.open("other");
    await s.open("fold-fence");
    assert.deepEqual(await folded(s), ["… 2 lines"], "the one that was folded stays folded and the one that was opened stays open");
    assert.equal(read(s.bundle, "fold-fence.md"), front() + page, "folding never writes to the page");
  });

  test("zoom shows one block with the way back, and zoom out restores the page", async (s) => {
    await s.openWith("zoom", "# Top\n\n- a\n  - b\n    - c\n- d");
    await goTo(s, 4, 6);
    await s.key("Control+Alt+ArrowRight");
    assert.deepEqual(await shown(s).then((l) => l.filter((x) => x !== "")), ["    - c"]);
    assert.deepEqual(await s.texts(".cm-zoomtrail button"), ["Page", "Top", "a", "b"]);
    await s.key("Control+Alt+ArrowLeft");
    assert.deepEqual(await s.texts(".cm-zoomtrail button"), ["Page", "Top", "a"]);
    await s.win.click(".cm-zoomtrail button");
    assert.equal(await s.win.$$eval(".cm-zoomtrail", (e) => e.length), 0);
    assert.ok((await shown(s)).includes("- d"));
  });

  test("while zoomed, select all and typing reach only the block shown", async (s) => {
    await s.openWith("zoom-edit", "- keep\n- mine\n  - inner\n- keep too");
    await goTo(s, 1, 4);
    await s.key("Control+Alt+ArrowRight");
    await s.key("Control+a");
    await s.type("- changed");
    await s.key("Control+Alt+ArrowLeft");
    await s.key("Control+Alt+ArrowLeft");
    assert.equal(await s.body(), "- keep\n- changed\n- keep too");
    assert.equal(await s.savedBody("zoom-edit"), "- keep\n- changed\n- keep too");
  });
});

suite("Zoom with the page rendered", null, (test) => {
  test("zoom covers the drawn properties too, and leaves the way back", async (s) => {
    await s.openWith("zoom-rendered", "# Top\n\n- a\n  - b\n- c");
    await s.key("Control+End");
    await s.key("ArrowUp");
    await s.key("ArrowUp");
    await s.key("Control+Alt+ArrowRight");
    assert.equal(await s.win.$$eval(".cm-props", (e) => e.length), 0);
    assert.deepEqual(await s.texts(".cm-zoomtrail button"), ["Page", "Top"]);
    await s.key("Control+Alt+ArrowLeft");
    await s.key("Control+Alt+ArrowLeft");
    assert.equal(await s.win.$$eval(".cm-props", (e) => e.length), 1);
  });
}, { rendered: true });

// The marker of a fold: always there (calm, but not hidden until the mouse is over), and the same
// place whether the block is open or folded: only the way it points changes.
const page = "# Plans\n\nIntro.\n\n- Alpha\n  - under alpha\n- Beta";

/** Where the marker of the line that starts with `text` is, from the top left of its line, and how visible it is at rest. */
async function marker(s, text) {
  await s.win.mouse.move(2, 2);
  await s.win.waitForTimeout(300); // a fade from the hover finishes
  return s.win.evaluate((t) => {
    const line = [...document.querySelectorAll(".cm-line")].find((l) => l.textContent.replace(/^[\s#•*-]+/, "").startsWith(t));
    const mark = line.querySelector(".cm-foldmark");
    const ink = (mark.querySelector("path") ?? mark).getBoundingClientRect();
    const box = line.getBoundingClientRect();
    const words = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let first = words.nextNode();
    while (first && !first.data.trim()) first = words.nextNode();
    const text = document.createRange();
    text.selectNodeContents(first);
    return {
      x: ink.left + ink.width / 2 - box.left,
      y: ink.top + ink.height / 2 - box.top,
      opacity: Number(getComputedStyle(mark).opacity),
      before: mark.getBoundingClientRect().right <= text.getBoundingClientRect().left,
      folded: mark.classList.contains("folded"),
    };
  }, text);
}

const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.5, `${what}: ${a} and ${b} are not the same place`);

for (const [rendered, name] of [[false, "as Markdown"], [true, "rendered"]]) {
  suite(`Fold marker ${name}`, null, (test) => {
    test("it shows without the mouse, and stays where it is when the block folds and opens", async (s) => {
      await s.openWith("fold-mark", page);
      for (const [text, at] of [["Plans", 0], ["Alpha", 4]]) {
        const open = await marker(s, text);
        assert.ok(open.opacity >= 0.4, `the marker of "${text}" is visible at rest (${open.opacity})`);
        assert.ok(open.before, `the marker of "${text}" is left of the text`);
        await goTo(s, at, 7);
        await s.key("Control+ArrowUp");
        const shut = await marker(s, text);
        assert.ok(shut.folded && shut.opacity >= open.opacity, `the marker of "${text}" is as visible folded as open`);
        near(shut.x, open.x, `"${text}" across`);
        near(shut.y, open.y, `"${text}" down`);
        await s.key("Control+ArrowDown");
      }
    });
  }, { rendered });
}
