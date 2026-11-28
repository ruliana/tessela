// Transitions: focus mode slides the side panels out and back without moving the page, and switching
// between rendered and source fades. The other suites run with reduced motion, so changes there are at once.

import assert from "node:assert/strict";
import { front, suite } from "../harness.mjs";

const bundle = () => ({ "alpha.md": `${front()}First **bold** paragraph.\n` });

const animating = (s, selector) => s.win.evaluate((sel) => document.querySelector(sel).getAnimations().length, selector);
const left = (s) => s.win.evaluate(() => document.querySelector(".cm-content").getBoundingClientRect().left);

suite("Transitions", bundle, (test) => {
  test("focus mode slides the panels out and back while the page stays where it is", async (s) => {
    await s.open("alpha");
    await s.win.waitForSelector(".cm-content");
    await s.win.waitForTimeout(450);
    const before = await left(s);
    // Both panels are drawn, moving, right after the toggle.
    await s.win.evaluate(() => document.querySelector("#focus-toggle").click());
    assert.ok((await animating(s, ".sidebar")) > 0, "the sidebar slides");
    assert.ok((await animating(s, "#backlinks")) > 0, "the backlinks slide");
    assert.equal(await s.win.isVisible(".sidebar"), true, "still drawn while it slides");
    assert.equal(await left(s), before, "the page did not move while the panels slid");
    await s.win.waitForFunction(() => document.querySelector(".sidebar").getAnimations().length === 0);
    assert.equal(await s.win.isHidden(".sidebar"), true);
    assert.equal(await s.win.isHidden("#backlinks"), true);
    assert.equal(await left(s), before);
    await s.win.evaluate(() => document.querySelector("#focus-toggle").click());
    assert.ok((await animating(s, ".sidebar")) > 0, "the sidebar slides back in");
    await s.win.waitForFunction(() => document.querySelector(".sidebar").getAnimations().length === 0);
    assert.equal(await s.win.evaluate(() => getComputedStyle(document.querySelector(".sidebar")).transform), "none");
    assert.equal(await left(s), before);
  });

  test("rendered and source fade the page out and in, and the Markdown changes between", async (s) => {
    await s.open("alpha");
    await s.win.waitForSelector(".cm-content");
    await s.win.evaluate(() => document.querySelector("#preview-toggle").click());
    assert.equal(await s.win.getAttribute("#preview-toggle", "aria-pressed"), "true");
    assert.ok((await animating(s, ".pane")) > 0, "the page fades");
    await s.win.waitForFunction(() => document.querySelector(".pane").getAnimations().length === 0);
    assert.equal(await s.win.evaluate(() => getComputedStyle(document.querySelector(".pane")).opacity), "1");
    assert.equal(((await s.win.locator(".cm-line", { hasText: "paragraph" }).first().textContent()) ?? "").includes("**"), false, "rendered");
  });

  test("reduced motion changes look at once", async (s) => {
    await s.win.emulateMedia({ reducedMotion: "reduce" });
    await s.win.evaluate(() => document.querySelector("#preview-toggle").click());
    assert.equal(await animating(s, ".pane"), 0);
    await s.win.evaluate(() => document.querySelector("#focus-toggle").click());
    assert.equal(await s.win.isHidden(".sidebar"), true);
    await s.win.evaluate(() => document.querySelector("#focus-toggle").click());
  });
}, { motion: true });
