// The `:` menu: a completion source that offers standard emoji by shortcode (shared/emoji.ts).

import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";

import { emojiNamed, emojiTrigger, matchEmoji } from "../shared/emoji";
import { inCode } from "./decorations";

export function emojiSource(context: CompletionContext): CompletionResult | null {
  const line = context.state.doc.lineAt(context.pos);
  const before = line.text.slice(0, context.pos - line.from);
  // Cheap test first: most keystrokes have no colon in the line.
  if (!before.includes(":")) return null;
  const trigger = emojiTrigger(before);
  if (!trigger || inCode(context.state, line.from + trigger.start)) return null;
  const found = matchEmoji(trigger.query);
  if (found.length === 0) return null;
  const options: Completion[] = found.map((e) => ({
    label: `:${e.names[0]!}:`,
    type: "emoji",
    apply: (view: EditorView, _c: Completion, from: number, to: number) => {
      view.dispatch({ changes: { from, to, insert: e.char }, selection: { anchor: from + e.char.length }, userEvent: "input.complete" });
    },
  }));
  return { from: line.from + trigger.start, filter: false, options };
}

/** The emoji drawn in front of a `:name:` option. */
export function emojiOption(completion: Completion): Node | null {
  if (completion.type !== "emoji") return null;
  const span = document.createElement("span");
  span.className = "cm-emoji-option";
  span.textContent = emojiNamed(completion.label.slice(1, -1))?.char ?? "";
  return span;
}
