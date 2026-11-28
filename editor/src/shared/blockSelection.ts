// Block selection as a value: which blocks are selected, and the moves that change it. It is what
// select mode holds (see `renderer/selectMode.ts`), kept free of the editor so that the rules can be
// tested on a page model alone (`editor/ARCHITECTURE.md`, principle 2).
//
// A selection is an anchor and a head, both nodes of the page model and siblings of each other, and the
// run of siblings between them, the ends included. A selected block includes the blocks it owns: an item
// brings the items nested in it, a heading its section, unless it is selected as its own text (`own`).
// Moving (Up, Down) selects a block as its own text; Escape then takes in what it owns, and each press
// after that the block around it; Shift+Escape gives each step back (the `focus` is the block they began on).
// Whatever two nodes are given, `makeSelection` makes them into the smallest run that holds both, so a
// selection is never a half block, and never spans two parents.
//
// Where the selection can go is limited to what is shown: every move takes a `Visible` that says whether a
// block is on view. A block inside a fold, or outside a zoom, is neither stepped to nor widened to.

import type { Text } from "@codemirror/state";

import type { PageModel, PageNode } from "./pageModel";

export interface BlockSelection {
  readonly anchor: PageNode;
  readonly head: PageNode;
  /**
   * A block selected as its own text, without the blocks it owns: an item without the items nested in it,
   * a heading without its section. Only for a single block that owns some.
   */
  readonly own: boolean;
  /** The block the selection began on: Escape widens it step by step, and Shift+Escape gives the steps back as far as it. */
  readonly focus: PageNode;
}

/** Whether a block is shown: its first line is not inside a fold or outside a zoom. */
export type Visible = (node: PageNode) => boolean;

export const everything: Visible = () => true;

/** What can be selected: everything but the page and its front matter, which is drawn as a title. */
export function selectable(n: PageNode | null | undefined): n is PageNode {
  return !!n && n.kind !== "page" && n.kind !== "frontmatter";
}

/** The last line (1-based) of a block's own text: all it has but the blocks it owns, and the blank lines before them. */
export function ownEndLine(n: PageNode): number {
  if (n.kind === "section") return n.startLine;
  const first = n.children[0];
  if (!first) return n.endLine;
  let end = Math.max(n.startLine, first.startLine - 1);
  while (end > n.startLine && n.model.doc.line(end).text.trim() === "") end--;
  return end;
}

/** Whether the block owns blocks: it has more than its own text. */
export function hasOwn(n: PageNode): boolean {
  return ownEndLine(n) < n.endLine;
}

/**
 * Whether a block is selected as its own text when it is stepped to: it owns blocks and they are shown. A
 * block whose children a fold hides is one line to the eye, and is taken with them.
 */
export function showsOwn(n: PageNode, visible: Visible): boolean {
  return hasOwn(n) && visible(n.children[0]!);
}

/** Whether items under `parent` are a list of their own: at the top of a page or a section. */
function listsIn(parent: PageNode | null): boolean {
  return parent === null || parent.kind === "page" || parent.kind === "section";
}

/** The node and the nodes around it, out to the page. */
function chain(n: PageNode): PageNode[] {
  const out = [n];
  for (const a of n.ancestors()) out.push(a);
  return out;
}

/**
 * The selection from `anchor` to `head`: the smallest run of siblings that holds them both. A node
 * that holds the other is the run by itself. Null when either is not something that can be selected.
 * `own` is for one block that owns others; `focus` is the block it began on (the anchor, when not said).
 */
export function makeSelection(anchor: PageNode, head: PageNode = anchor, own = false, focus: PageNode = anchor): BlockSelection | null {
  if (!selectable(anchor) || !selectable(head) || anchor.model !== head.model) return null;
  const up = chain(anchor);
  const hs = chain(head);
  const common = up.find((n) => hs.includes(n));
  if (!common) return null;
  const start = selectable(focus) && focus.model === anchor.model ? focus : anchor;
  if (common === anchor || common === head) {
    return selectable(common) ? { anchor: common, head: common, own: own && anchor === head && hasOwn(common), focus: start } : null;
  }
  const a = up[up.indexOf(common) - 1]!;
  const h = hs[hs.indexOf(common) - 1]!;
  if (!selectable(a) || !selectable(h)) return null;
  return { anchor: a, head: h, own: false, focus: start };
}

/** The blocks of the run, in page order. */
export function membersOf(sel: BlockSelection): PageNode[] {
  const siblings = sel.anchor.parent!.children;
  const a = siblings.indexOf(sel.anchor);
  const h = siblings.indexOf(sel.head);
  return siblings.slice(Math.min(a, h), Math.max(a, h) + 1);
}

/** Whether the head is above the anchor: the selection was taken in upwards. */
export function reversed(sel: BlockSelection): boolean {
  const siblings = sel.anchor.parent!.children;
  return siblings.indexOf(sel.head) < siblings.indexOf(sel.anchor);
}

/** The first and last line the selection covers, 0-based and both included. */
export function selectedLines(sel: BlockSelection): [number, number] {
  const members = membersOf(sel);
  const first = members[0]!.startLine - 1;
  return [first, sel.own ? ownEndLine(members[0]!) - 1 : members[members.length - 1]!.endLine - 1];
}

/** The text the selection covers, as a range of the page: whole lines, from the first column to the end of the last. */
export function selectedSpan(model: PageModel, sel: BlockSelection): { from: number; to: number } {
  const [first, last] = selectedLines(sel);
  return { from: model.doc.line(first + 1).from, to: model.doc.line(last + 1).to };
}

/** The first block that starts on a line (1-based): the outermost, when an item and what is in it start together. */
export function nodeStartingAt(model: PageModel, line: number): PageNode | null {
  return model.nodes.find((n) => n.startLine === line && selectable(n)) ?? null;
}

// ---- moving ----------------------------------------------------------------------

/**
 * Up and Down in select mode: the block before or after the selected ones, in the order the page is read
 * and as it is shown, as deep as it goes: code blocks, quotes and nested items are blocks like any other. The
 * block is selected as its own text, so that Down on a parent goes into its first child, and Up goes to the
 * last (deepest) block of what is above and never takes in the children of the parent it reaches. A run of
 * blocks is left by its end. Null at the ends of what is shown.
 */
export function stepBlock(model: PageModel, sel: BlockSelection, dir: "up" | "down", visible: Visible = everything): BlockSelection | null {
  const [first, last] = selectedLines(sel);
  const all = model.readingOrder().filter((n) => selectable(n) && visible(n));
  const b = dir === "down" ? all.find((c) => c.startLine - 1 > last) : all.findLast((c) => c.startLine - 1 < first);
  return b ? makeSelection(b, b, showsOwn(b, visible)) : null;
}

/** The sibling of `node` in a direction when it can be taken in: it exists and is shown. */
function neighbourOf(node: PageNode, dir: "up" | "down", visible: Visible): PageNode | null {
  const siblings = node.parent ? node.parent.children : [];
  const n = siblings[siblings.indexOf(node) + (dir === "down" ? 1 : -1)];
  return selectable(n) && visible(n) ? n : null;
}

/**
 * Shift+Up and Shift+Down: the head moves to the next block in that direction and the selection is made
 * again from the anchor. From a block that is its own text the first step takes in what it owns. Past the
 * last (or first) block of a parent the head climbs: the parent is selected. A run of items at the top of a
 * page or a section is a list, and is taken in whole, as a paragraph or a heading is, when the selection
 * comes to it from outside. With the head above the anchor, Shift+Down takes a block back out again.
 * Null when there is nowhere to go.
 */
export function extendBlock(sel: BlockSelection, dir: "up" | "down", visible: Visible = everything): BlockSelection | null {
  const { anchor, head } = sel;
  if (sel.own && dir === "down") return makeSelection(head, head, false, sel.focus);
  const siblings = head.parent!.children;
  const ai = siblings.indexOf(anchor);
  const hi = siblings.indexOf(head);
  const step = dir === "down" ? 1 : -1;
  const growing = dir === "down" ? hi >= ai : hi <= ai;
  if (growing) {
    let to = neighbourOf(head, dir, visible);
    if (to) {
      if (to.kind === "item" && head.kind !== "item" && listsIn(to.parent)) {
        // A list is one step: go to its last item (or its first, going up).
        for (let n: PageNode | null = to; n?.kind === "item"; n = neighbourOf(n, dir, visible)) to = n;
      }
      return makeSelection(anchor, to, false, sel.focus);
    }
    const parent = head.parent;
    return parent && selectable(parent) && visible(parent) ? makeSelection(parent, parent, false, sel.focus) : null;
  }
  let to = siblings[hi + step]!;
  if (head.kind === "item" && anchor.kind !== "item" && listsIn(head.parent)) {
    // Out of a list the same way it was entered: whole.
    let k = hi;
    while (siblings[k + step]?.kind === "item") k += step;
    to = siblings[k + step]!;
  }
  return makeSelection(anchor, to, false, sel.focus);
}

/** A selection the page can be widened to, with the lines it covers (0-based, both included). */
interface Unit {
  sel: BlockSelection;
  from: number;
  to: number;
}

/** Every selection Escape can widen to: each block, as its own text and then with what it owns, each list, the page. */
function unitsOf(model: PageModel, visible: Visible): Unit[] {
  const out: Unit[] = [];
  const add = (sel: BlockSelection | null): void => {
    if (!sel) return;
    const [from, to] = selectedLines(sel);
    out.push({ sel, from, to });
  };
  for (const n of model.nodes) {
    if (!selectable(n) || !visible(n)) continue;
    add(makeSelection(n));
    if (showsOwn(n, visible)) add(makeSelection(n, n, true));
  }
  for (const parent of [model.root, ...model.nodes]) {
    if (!listsIn(parent)) continue;
    let run: PageNode[] = [];
    const flush = (): void => {
      if (run.length > 1) add(makeSelection(run[0]!, run[run.length - 1]!));
      run = [];
    };
    for (const c of parent.children) {
      if (c.kind === "item" && visible(c)) run.push(c);
      else flush();
    }
    flush();
  }
  const body = model.root.children.filter((c) => selectable(c) && visible(c));
  if (body.length > 0) add(makeSelection(body[0]!, body[body.length - 1]!));
  return out;
}

/**
 * Escape: the selection one step wider than `cover`, a range of the page (the cursor or the text selected
 * while editing, or the blocks selected already): the block at the cursor as its own text, then with what it
 * owns, and the one around it each time: the parent item, the list, the section under its heading, the
 * section that holds that and in the end the whole page. A block that owns nothing has one step. Only what
 * is shown counts, so a zoom is a limit. `focus` is the block the steps began on, when they have. Null when
 * there is nothing wider, or when a cursor is in the gap between blocks.
 */
export function widenBlock(model: PageModel, cover: { from: number; to: number }, visible: Visible = everything, focus?: PageNode): BlockSelection | null {
  if (cover.from === cover.to) {
    const line = model.doc.lineAt(cover.from).number;
    const n = model.nodeAtLine(line);
    // A cursor in a gap between blocks has nothing to take in.
    if (n.kind === "page" || (n.kind === "section" && n.startLine !== line)) return null;
  }
  let best: BlockSelection | null = null;
  let size = Infinity;
  for (const u of unitsOf(model, visible)) {
    const from = model.doc.line(u.from + 1).from;
    const to = model.doc.line(u.to + 1).to;
    // It must hold the cover and be wider than it.
    if (from > cover.from || to < cover.to || (from === cover.from && to === cover.to)) continue;
    if (u.to - u.from < size) {
      size = u.to - u.from;
      best = u.sel;
    }
  }
  return best && makeSelection(best.anchor, best.head, best.own, focus ?? best.focus);
}

/**
 * Shift+Escape: the selection Escape came from, one step narrower: the widest that lies inside the selection
 * and still holds the block the steps began on. Null when it is already as narrow as that.
 */
export function shrinkBlock(model: PageModel, sel: BlockSelection, visible: Visible = everything): BlockSelection | null {
  const [from, to] = selectedLines(sel);
  const start = sel.focus.startLine - 1;
  const end = ownEndLine(sel.focus) - 1;
  let best: BlockSelection | null = null;
  let size = -1;
  for (const u of unitsOf(model, visible)) {
    if (u.from < from || u.to > to || (u.from === from && u.to === to)) continue;
    if (u.from > start || u.to < end) continue;
    if (u.to - u.from > size) {
      size = u.to - u.from;
      best = u.sel;
    }
  }
  return best && makeSelection(best.anchor, best.head, best.own, sel.focus);
}

// ---- removing ------------------------------------------------------------------------

/**
 * What to cut out of the page to remove the blocks on lines `first` to `last` (0-based): the lines and
 * the blank lines that went with them, so that what is left keeps the same space between its blocks.
 * Between two blocks one gap stays, the larger of the two; at an end of the page the gap goes. The
 * range always starts and ends at a line break or at an end of the page.
 */
export function removalRange(doc: Text, first: number, last: number): { from: number; to: number } {
  const blank = (i: number): boolean => doc.line(i + 1).text.trim() === "";
  let before = first - 1;
  while (before >= 0 && blank(before)) before--;
  let after = last + 1;
  while (after < doc.lines && blank(after)) after++;
  if (before >= 0 && after < doc.lines) {
    const upto = last + Math.min(first - 1 - before, after - last - 1);
    return { from: doc.line(first + 1).from, to: doc.line(upto + 2).from };
  }
  if (before >= 0) return { from: doc.line(before + 1).to, to: doc.line(last + 1).to };
  if (after < doc.lines) return { from: doc.line(first + 1).from, to: doc.line(after + 1).from };
  return { from: 0, to: doc.length };
}
