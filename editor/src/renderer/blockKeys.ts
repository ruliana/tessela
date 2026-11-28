// The keys that act on blocks, as one table. Each key says what it does while editing and what it does in
// select mode (renderer/selectMode.ts: blocks selected as blocks), and `respond(state, key)` is the whole
// state machine: a function of the state and the key that answers a transaction, or says the key is not
// taken. The wiring below is only a keymap that asks it. A key that is not in the table, in either mode,
// leaves select mode if it moves the selection or changes the text (that is the rule in selectMode.ts), so
// every way out is listed here: Enter, Shift+Enter, Space, Left, Right, a character, Backspace's and Delete's last block.
// The logic of the edits is in shared/blocks.ts (Tab, Shift+Tab,
// Alt+Up/Down) and of the selection in shared/blockSelection.ts; both read the page model.
//
// Escape is resolved here, in this order: a menu or popup that is open takes it first (they bind it above
// this keymap), then the block selection widens (the block, what it owns, its parent, the section, the
// page), and Shift+Escape gives a step back. With nothing left to widen it does nothing: it never leaves
// focus mode, which has a toggle of its own.

import { ChangeSet, type EditorState, type Extension, Prec, type TransactionSpec } from "@codemirror/state";
import { EditorView, type KeyBinding, keymap } from "@codemirror/view";

import {
  type BlockSelection,
  extendBlock,
  makeSelection,
  membersOf,
  selectedLines,
  selectedSpan,
  shrinkBlock,
  stepBlock,
  removalRange,
  widenBlock,
} from "../shared/blockSelection";
import { type BlockEdit, blockMoves, follow } from "../shared/blockEdit";
import { type Sel, indent, lineAbove, move, outdent } from "../shared/blocks";
import { toggleTask } from "../shared/format";
import type { Help } from "../shared/keys";
import type { PageModel, PageNode } from "../shared/pageModel";
import { parsePage } from "../shared/pageText";
import { pageModel } from "./pageModelField";
import { type Target, blockSelection, isSelecting, selectAtSpec, selectModeState, selectionSpec, visibleIn } from "./selectMode";

/** The key is taken, and nothing happens: it must not move the cursor either. */
export const STAY: unique symbol = Symbol("stay");

/** What a key does: a transaction, nothing (STAY), or the key is not taken (null). */
export type Reply = TransactionSpec | typeof STAY | null;
export type Action = (state: EditorState) => Reply;

// ---- edits as transactions ---------------------------------------------------------------------

/** The transaction part of an edit: its changes, and where text moved, so that what lives beside the text (folds) goes along. */
export function editSpec(edit: BlockEdit): TransactionSpec {
  return edit.moves.length > 0 && !edit.changes.empty ? { changes: edit.changes, annotations: blockMoves.of(edit.moves) } : { changes: edit.changes };
}

/** The offset of the first character of the line a node starts on. */
const startOffset = (state: EditorState, n: { startLine: number }): number => state.doc.line(n.startLine).from;

/**
 * Selects, after a change, the blocks that start on the lines of the positions `targets` says (offsets of the
 * text the change makes). The page is read again for that, with the reader the editor's model is made by.
 * When no block is there the selection is just where `fallback` puts the cursor, and the mode ends.
 */
function afterChange(
  state: EditorState,
  edit: BlockEdit,
  targets: Target | null,
  fallback: number,
): TransactionSpec {
  const doc = edit.changes.apply(state.doc);
  const spec = targets ? selectAtSpec(doc, parsePage(doc.toString()), targets) : null;
  return { ...editSpec(edit), userEvent: "input", ...(spec ?? { selection: { anchor: Math.min(fallback, doc.length) }, scrollIntoView: true }) };
}

// ---- the table's actions -----------------------------------------------------------------------

/** Tab, Shift+Tab, Alt+Up/Down: an edit of the blocks at the cursor, or of the selected ones (which stay selected). */
function blockEdit(op: (model: PageModel, sel: Sel) => BlockEdit | null): Action {
  return (state) => {
    const model = state.field(pageModel);
    const { anchor, head } = state.selection.main;
    const edit = op(model, { anchor, head });
    if (!edit) return null;
    const blocks = state.field(blockSelection, false);
    // Nothing changed (the first block cannot move up, or the two blocks that swapped read the same): the selection stays as it is.
    if (blocks) {
      if (edit.changes.empty) return STAY;
      // The same blocks, wherever their text went.
      const at = (n: { startLine: number }) => follow(edit, startOffset(state, n));
      return afterChange(state, edit, { anchor: at(blocks.anchor), head: at(blocks.head), own: blocks.own, focus: at(blocks.focus) }, head);
    }
    const selection = { anchor: follow(edit, anchor), head: follow(edit, head) };
    return edit.changes.empty ? { selection } : { ...editSpec(edit), selection, userEvent: "input" };
  };
}

/**
 * Escape: select the block at the cursor as its own text, then with what it owns, then the one around it each
 * time. With nothing wider it does nothing (it is not taken, while editing in a gap between blocks).
 */
const escape: Action = (state) => {
  const model = state.field(pageModel);
  const blocks = state.field(blockSelection, false);
  const { from, to } = state.selection.main;
  const next = widenBlock(model, blocks ? selectedSpan(model, blocks) : { from, to }, visibleIn(state), blocks?.focus);
  if (next) return selectionSpec(state, next);
  return blocks ? STAY : null;
};

/** Shift+Escape in select mode: the selection Escape widened from, one step back. */
const shrink: Action = (state) => {
  const blocks = state.field(blockSelection, false);
  if (!blocks) return null;
  const next = shrinkBlock(state.field(pageModel), blocks, visibleIn(state));
  return next ? selectionSpec(state, next) : STAY;
};

/**
 * Up and Down in select mode: the block before or after, in reading order, as far as it is shown, as deep
 * as it goes. A block is selected as its own text, so Down on a parent goes into its first child, and Up
 * goes to the last block above, never the parent with its children.
 */
const step =
  (dir: "up" | "down"): Action =>
  (state) => {
    const blocks = state.field(blockSelection, false);
    if (!blocks) return null;
    const next = stepBlock(state.field(pageModel), blocks, dir, visibleIn(state));
    return next ? selectionSpec(state, next) : STAY;
  };

/** Shift+Up and Shift+Down in select mode: take in the next block, or the parent, or give one back. */
const extend =
  (dir: "up" | "down"): Action =>
  (state) => {
    const blocks = state.field(blockSelection, false);
    if (!blocks) return null;
    const next = extendBlock(blocks, dir, visibleIn(state));
    return next ? selectionSpec(state, next) : STAY;
  };

/** The first and the last character of the selected blocks: where Space, Left, Right and Enter put the cursor. */
function edge(end: boolean): Action {
  return (state) => {
    const blocks = state.field(blockSelection, false);
    if (!blocks) return null;
    const span = selectedSpan(state.field(pageModel), blocks);
    return { selection: { anchor: end ? span.to : span.from }, scrollIntoView: true };
  };
}

/**
 * Shift+Enter: a new line above the line the cursor is on (above the first selected block in select mode),
 * with the cursor in it. Another item above an item, a paragraph above a block, a plain line inside one.
 */
const openAbove: Action = (state) => {
  const insertion = lineAbove(state.field(pageModel), state.selection.main.from);
  if (!insertion) return null;
  const { at, insert, caret } = insertion;
  return { changes: { from: at, insert }, selection: { anchor: at + caret }, scrollIntoView: true, userEvent: "input" };
};

/** What removing the selected blocks does: the change, and the blocks to select in the page that is left (the next one, or the one before at the end). */
function removing(state: EditorState, blocks: BlockSelection): TransactionSpec {
  const model = state.field(pageModel);
  const visible = visibleIn(state);
  const [first, last] = selectedLines(blocks);
  const range = removalRange(state.doc, first, last);
  const changes = ChangeSet.of([{ from: range.from, to: range.to }], state.doc.length);
  const next = stepBlock(model, blocks, "down", visible);
  const target = next ?? stepBlock(model, blocks, "up", visible);
  const spec = target
    ? (() => {
        // The block that is left to select: where its first line goes, which is where it was when it lies before the cut.
        const at = changes.mapPos(startOffset(state, target.anchor), 1);
        return afterChange(state, { changes, moves: [] }, { anchor: at, head: at, own: target.own, focus: at }, range.from);
      })()
    : { changes, selection: { anchor: Math.min(range.from, changes.newLength) } };
  return { ...spec, userEvent: "delete" };
}

/** Backspace and Delete in select mode: the blocks go, and select mode stays. */
const remove: Action = (state) => {
  const blocks = state.field(blockSelection, false);
  return blocks ? removing(state, blocks) : null;
};

/** What Ctrl+X takes: the text of the blocks as Markdown, and the transaction that removes them. */
export function cutBlocks(state: EditorState): { text: string; spec: TransactionSpec } | null {
  const blocks = state.field(blockSelection, false);
  if (!blocks) return null;
  const { from, to } = selectedSpan(state.field(pageModel), blocks);
  return { text: state.sliceDoc(from, to), spec: removing(state, blocks) };
}

/** Ctrl+D in select mode: a copy under the selected blocks, and the copy is what is selected. */
const duplicate: Action = (state) => {
  const blocks = state.field(blockSelection, false);
  if (!blocks) return null;
  const [first, last] = selectedLines(blocks);
  const from = state.doc.line(first + 1).from;
  const end = state.doc.line(last + 1).to;
  // Items go on the next line, as one more item; anything else is set apart by a blank line.
  const sep = membersOf(blocks).every((n) => n.kind === "item") ? "\n" : "\n\n";
  const changes = ChangeSet.of([{ from: end, insert: sep + state.sliceDoc(from, end) }], state.doc.length);
  // The copy starts after the separator, and each block of it is as far into it as the original is into its text.
  const at = (n: { startLine: number }) => end + sep.length + startOffset(state, n) - from;
  return afterChange(state, { changes, moves: [] }, { anchor: at(blocks.anchor), head: at(blocks.head), own: blocks.own, focus: at(blocks.focus) }, state.selection.main.head);
};

/** Ctrl+Enter in select mode: ticks or unticks the selected items (a plain item becomes a task). */
const tick: Action = (state) => {
  const blocks = state.field(blockSelection, false);
  if (!blocks) return null;
  const edits = membersOf(blocks).flatMap((n) => {
    if (n.kind !== "item") return [];
    const line = state.doc.line(n.startLine);
    const edit = toggleTask(line.text);
    return edit ? [{ from: line.from, to: line.to, insert: edit.text }] : [];
  });
  if (edits.length === 0) return STAY;
  const changes = ChangeSet.of(edits, state.doc.length);
  // Only the text of the lines changes: the blocks start where they started.
  const at = (n: { startLine: number }) => changes.mapPos(startOffset(state, n), -1);
  return afterChange(state, { changes, moves: [] }, { anchor: at(blocks.anchor), head: at(blocks.head), own: blocks.own, focus: at(blocks.focus) }, state.selection.main.head);
};

/** A character typed in select mode goes to the start of the blocks, and never replaces them. */
export function typed(state: EditorState, text: string): TransactionSpec | null {
  const blocks = state.field(blockSelection, false);
  if (!blocks) return null;
  const { from } = selectedSpan(state.field(pageModel), blocks);
  return { changes: { from, insert: text }, selection: { anchor: from + text.length }, scrollIntoView: true, userEvent: "input.type" };
}

/** Shift+click on a block in select mode: the selection is taken from its anchor to that block. */
export function extendTo(state: EditorState, pos: number): TransactionSpec | null {
  const blocks = state.field(blockSelection, false);
  if (!blocks) return null;
  const model = state.field(pageModel);
  // The block at the click: what holds the position, out to the first that can be selected.
  let node: PageNode | null = model.nodeAt(pos);
  while (node && (node.kind === "page" || node.kind === "frontmatter")) node = node.parent;
  if (!node || !visibleIn(state)(node)) return null;
  const next = makeSelection(blocks.anchor, node);
  return next ? selectionSpec(state, next) : null;
}

// ---- the table ------------------------------------------------------------------------------

export const KEYS = [
  "Escape",
  "Shift-Escape",
  "ArrowUp",
  "ArrowDown",
  "Shift-ArrowUp",
  "Shift-ArrowDown",
  "Enter",
  "Shift-Enter",
  " ",
  "ArrowLeft",
  "ArrowRight",
  "Backspace",
  "Delete",
  "Tab",
  "Shift-Tab",
  "Alt-ArrowUp",
  "Alt-ArrowDown",
  "Mod-d",
  "Mod-Enter",
] as const;
export type Key = (typeof KEYS)[number];

/** What each key does while editing (the text, or the block at the cursor) and in select mode. A key with no action in a mode is CodeMirror's. */
const TABLE: Record<Key, { editing?: Action; selecting?: Action }> = {
  Escape: { editing: escape, selecting: escape },
  "Shift-Escape": { selecting: shrink },
  ArrowUp: { selecting: step("up") },
  ArrowDown: { selecting: step("down") },
  "Shift-ArrowUp": { selecting: extend("up") },
  "Shift-ArrowDown": { selecting: extend("down") },
  Enter: { selecting: edge(true) },
  "Shift-Enter": { editing: openAbove, selecting: openAbove },
  " ": { selecting: edge(false) },
  ArrowLeft: { selecting: edge(false) },
  ArrowRight: { selecting: edge(true) },
  Backspace: { selecting: remove },
  Delete: { selecting: remove },
  Tab: { editing: blockEdit(indent), selecting: blockEdit(indent) },
  "Shift-Tab": { editing: blockEdit(outdent), selecting: blockEdit(outdent) },
  "Alt-ArrowUp": { editing: blockEdit((m, s) => move(m, s, "up")), selecting: blockEdit((m, s) => move(m, s, "up")) },
  "Alt-ArrowDown": { editing: blockEdit((m, s) => move(m, s, "down")), selecting: blockEdit((m, s) => move(m, s, "down")) },
  "Mod-d": { selecting: duplicate },
  "Mod-Enter": { selecting: tick },
};

/**
 * What each key is called in the which-key panel, by mode. A key of the table that has no line here does not
 * compile, so a new key cannot be added without saying what it does.
 */
const HELP: Record<Key, Help> = {
  Escape: { editing: "Select the block", selecting: "Select more: the children, then the parent, the section, the page" },
  "Shift-Escape": { selecting: "Select less: give back the last Esc" },
  ArrowUp: { selecting: "Select the deepest block above" },
  ArrowDown: { selecting: "Select the block below, or the first child" },
  "Shift-ArrowUp": { selecting: "Add the block above, or give one back" },
  "Shift-ArrowDown": { selecting: "Add the block below, or give one back" },
  Enter: { selecting: "Edit at the end of the blocks" },
  "Shift-Enter": { editing: "Open a line above", selecting: "Open a line above the blocks" },
  " ": { selecting: "Edit at the start of the blocks" },
  ArrowLeft: { selecting: "Edit at the start of the blocks" },
  ArrowRight: { selecting: "Edit at the end of the blocks" },
  Backspace: { selecting: "Delete the blocks" },
  Delete: { selecting: "Delete the blocks" },
  Tab: { editing: "Indent the block", selecting: "Indent the blocks" },
  "Shift-Tab": { editing: "Outdent the block", selecting: "Outdent the blocks" },
  "Alt-ArrowUp": { editing: "Move the block up", selecting: "Move the blocks up" },
  "Alt-ArrowDown": { editing: "Move the block down", selecting: "Move the blocks down" },
  "Mod-d": { selecting: "Duplicate the blocks" },
  "Mod-Enter": { selecting: "Tick or untick the items" },
};

/** What `key` does in `state`: the whole machine, with no window. The mode is whether blocks are selected. */
export function respond(state: EditorState, key: Key): Reply {
  const row = TABLE[key];
  const action = isSelecting(state) ? row.selecting : row.editing;
  return action ? action(state) : null;
}

// ---- the keymap ------------------------------------------------------------------------------

function binding(key: Key): KeyBinding {
  const help = Object.fromEntries(Object.entries(HELP[key]).map(([context, label]) => [context, { label, group: "Blocks" }]));
  return {
    key,
    help,
    run(view: EditorView): boolean {
      const reply = respond(view.state, key);
      if (reply === null) return false;
      if (reply !== STAY) view.dispatch(reply);
      return true;
    },
  };
}

/** The keys of select mode that CodeMirror's own bindings (find, ticking a task) would otherwise take. */
const BEFORE_OTHERS: Key[] = ["Mod-d", "Mod-Enter"];

export const blockKeymap: Extension = [
  selectModeState,
  // What is typed in select mode goes to the start of the blocks, and never replaces them.
  EditorView.inputHandler.of((view, _from, _to, text) => {
    const spec = typed(view.state, text);
    if (!spec) return false;
    view.dispatch(spec);
    return true;
  }),
  EditorView.domEventHandlers({
    // Cut takes the whole blocks, as Markdown, and they go: the selected text is not what is selected.
    cut(event, view) {
      const cut = cutBlocks(view.state);
      if (!cut || !event.clipboardData) return false;
      event.clipboardData.setData("text/plain", cut.text);
      event.preventDefault();
      view.dispatch(cut.spec);
      return true;
    },
    // Shift+click on another block takes in everything between. (A drag stays a text selection.)
    mousedown(event, view) {
      if (!event.shiftKey || !isSelecting(view.state)) return false;
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      const spec = pos === null ? null : extendTo(view.state, pos);
      if (!spec) return false;
      event.preventDefault();
      view.dispatch(spec);
      return true;
    },
  }),
  Prec.highest(keymap.of(BEFORE_OTHERS.map(binding))),
  Prec.high(keymap.of(KEYS.filter((k) => !BEFORE_OTHERS.includes(k)).map(binding))),
];
