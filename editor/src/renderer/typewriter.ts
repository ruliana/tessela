// Typewriter scrolling: while you type or move the cursor with the keys, the window scrolls so that
// the line you are on stays at one place, the golden ratio from the bottom by default (shared/typewriter.ts). On by
// default; the config folder's settings.json can turn it off or move the line (`{"editor": {"typewriter": false,
// "typewriterLine": 0.5}}`).

import type { EditorState, Extension, Transaction } from "@codemirror/state";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";

import { selectionDelta, typewriterDelta } from "../shared/typewriter";
import { isSelecting } from "./selectMode";

/**
 * Whether a transaction is the user writing or moving: one that asks to scroll the cursor into view,
 * except a click or a drag, which must not move the text under the mouse. A load or a jump to a heading
 * scrolls by its own effect and does not ask.
 */
export function wantsTypewriter(tr: Transaction): boolean {
  return tr.scrollIntoView && !tr.isUserEvent("select.pointer");
}

/**
 * Whether the cursor stays on its line of the page (and no line was added or removed): the writer is
 * typing along it. When the line wraps, the cursor drops a row and the text has to follow, and a jump
 * of a row in the middle of a word reads as the page trembling, so that scroll glides.
 */
export function alongLine(before: EditorState, after: EditorState): boolean {
  return before.doc.lines === after.doc.lines && before.doc.lineAt(before.selection.main.head).number === after.doc.lineAt(after.selection.main.head).number;
}

/** The nearest ancestor that scrolls: the stack of cards, a peek panel, or the editor's own scroller. */
function scroller(view: EditorView): HTMLElement {
  for (let el = view.dom.parentElement; el; el = el.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  }
  return view.scrollDOM;
}

/** How far the window should scroll for the selected blocks of `view`, from line blocks: the start of a tall selection may be outside the drawn lines. */
function selectionScroll(view: EditorView, area: HTMLElement, line: number): number {
  const { from, to } = view.state.selection.main;
  const top = view.documentTop + view.lineBlockAt(from).top;
  const bottom = view.documentTop + view.lineBlockAt(to).bottom;
  return selectionDelta(top, bottom, area.getBoundingClientRect().top, area.clientHeight, line);
}

/** `line` is the fraction of the window's height, from its top, where the line is kept; null while typewriter scrolling is off (asked at every change). */
export function typewriter(line: () => number | null): Extension {
  return [
    // Select mode: CodeMirror scrolls the selection's head (the end of it, going down) into view after the
    // writes of a measure, which would undo ours, so the selection is placed here, in place of that scroll.
    EditorView.scrollHandler.of((view, range) => {
      const at = line();
      if (at === null || !isSelecting(view.state) || range.head !== view.state.selection.main.head) return false;
      const area = scroller(view);
      area.scrollTop += selectionScroll(view, area, at);
      return true;
    }),
    ViewPlugin.fromClass(
      class {
        update(update: ViewUpdate) {
          if (line() === null || !update.view.hasFocus || !update.transactions.some(wantsTypewriter)) return;
          const along = alongLine(update.startState, update.state);
          update.view.requestMeasure({
            key: this,
            read: (view) => {
              const at = line();
              if (at === null) return null;
              const area = scroller(view);
              // Heights of lines not drawn yet are estimates, so a selection is placed again once they are measured.
              if (isSelecting(view.state)) return { area, delta: selectionScroll(view, area, at) };
              const box = view.coordsAtPos(view.state.selection.main.head);
              if (!box) return null;
              return { area, delta: typewriterDelta(box.top, area.getBoundingClientRect().top, area.clientHeight, at) };
            },
            write: (found) => {
              if (!found || found.delta === 0) return;
              if (along) found.area.scrollTo({ top: found.area.scrollTop + found.delta, behavior: "smooth" });
              else found.area.scrollTop += found.delta;
            },
          });
        }
      },
    ),
  ];
}
