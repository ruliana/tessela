// Where the keyboard is, as a value in the editor's state, and what its keys do there. The context is a
// pure function of the state: `find` while a field of the find box has the focus, else `selecting` while
// blocks are selected, else `editing`; and none while the keyboard is not in this editor at all. The
// shortcuts of a context are read from the editor's live keymaps (shared/keys.ts), never listed twice.

import { searchPanelOpen } from "@codemirror/search";
import { type EditorState, type Extension, StateEffect, StateField } from "@codemirror/state";
import { keymap } from "@codemirror/view";

import { type KeyContext, type Shortcut, platformOf, shortcuts } from "../shared/keys";
import { editorFocus } from "./reveal";
import { isSelecting } from "./selectMode";

const findFocus = StateEffect.define<boolean>();

/** Whether a field of the find box has the keyboard focus: set by the box (`setFindFocus`), and only while it is open. */
const findFocused = StateField.define<boolean>({
  create: () => false,
  update: (value, tr) => tr.effects.reduce((v, e) => (e.is(findFocus) ? e.value : v), value) && searchPanelOpen(tr.state),
});

/** What the find box does when a field of it gains or loses the focus. */
export const setFindFocus = (on: boolean) => findFocus.of(on);

/** Part of every editor: keeps the find box's focus in the state. */
export const keyContextField: Extension = findFocused;

/** The context the keyboard is in for this editor, or null while it is not in it. */
export function keyContext(state: EditorState): KeyContext | null {
  if (state.field(findFocused, false)) return "find";
  if (!state.field(editorFocus, false)) return null;
  return isSelecting(state) ? "selecting" : "editing";
}

/** The shortcuts of `context` in the keymaps of `state`, as they are in force now. */
export function liveShortcuts(state: EditorState, context: KeyContext): Shortcut[] {
  return shortcuts(state.facet(keymap), context, platformOf(navigator.userAgent));
}
