// The which-key mod: a panel in the right column ("Keys") that lists the shortcuts of the context the
// keyboard is in: typing in a page, blocks selected as blocks, or a field of the find box. The keys come
// from the editor's live keymaps (`ctx.keys.shortcuts`), so a key that a mod adds, or that select mode
// changes, is there without this mod being told; the keys that work everywhere come from the window's
// commands. "Show the shortcuts" in the palette (or Ctrl+Alt+K) reveals it.

import type { EditorView, ViewUpdate } from "@codemirror/view";

import { el } from "../../renderer/dom";
import type { ModContext } from "../../renderer/mods";
import type { KeyContext } from "../../shared/keys";
import { CONTEXT_TITLES, grouped } from "./plan";

const STYLE = `
.wk-context { margin: 0 0 12px; font: 600 18px/1.2 var(--serif); color: var(--text); }
.wk-group + .wk-group, .wk-anywhere { margin-top: 14px; }
.wk-group-name { margin: 0 0 4px; font: 600 10.5px/1 var(--sans); letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
.wk-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 3px 0; font-size: 13px; }
.wk-label { min-width: 0; overflow-wrap: anywhere; }
.wk-keys { display: flex; flex: none; gap: 3px; }
.wk-keys kbd { min-width: 1.5em; padding: 2px 5px; border: 1px solid var(--border); border-bottom-width: 2px; border-radius: 4px; background: var(--bg); font: 500 11px/1.2 var(--mono); color: var(--muted); text-align: center; }
.wk-empty { margin: 0; font-size: 13px; color: var(--muted); }
`;

export default function (ctx: ModContext): void {
  const { ViewPlugin } = ctx.cm.view;
  const panel = ctx.slots.panel({ id: "whichkey", title: "Keys" });
  panel.root.id = "whichkey";
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.append(style);

  /** The context drawn now, so that an update that does not change it draws nothing. */
  let drawn: KeyContext | null = null;

  const row = (keys: string[], label: string) =>
    el("div", { class: "wk-row" }, el("span", { class: "wk-label" }, label), el("span", { class: "wk-keys" }, ...keys.map((k) => el("kbd", {}, k))));

  function draw(view: EditorView, context: KeyContext): void {
    drawn = context;
    const list = ctx.keys.shortcuts(view.state, context);
    const everywhere = ctx.keys.everywhere();
    panel.root.replaceChildren(
      el("div", { class: "wk-context" }, CONTEXT_TITLES[context]),
      el(
        "div",
        { class: "wk-list" },
        ...(list.length === 0
          ? [el("p", { class: "wk-empty" }, "Nothing here has a shortcut of its own.")]
          : grouped(list).map((g) => el("section", { class: "wk-group" }, ...(g.name ? [el("div", { class: "wk-group-name" }, g.name)] : []), ...g.rows.map((r) => row(r.keys, r.label))))),
      ),
      ...(everywhere.length === 0
        ? []
        : [el("section", { class: "wk-anywhere" }, el("div", { class: "wk-group-name" }, "Anywhere"), ...everywhere.map((r) => row(r.keys, r.label)))]),
    );
  }

  ctx.editor.extend(() =>
    ViewPlugin.fromClass(
      class {
        constructor(view: EditorView) {
          // Before the keyboard is in any editor the panel shows what typing has.
          if (drawn === null) draw(view, "editing");
        }
        update(update: ViewUpdate) {
          const now = ctx.keys.context(update.state);
          // While the keyboard is elsewhere (the panel itself, the sidebar) the panel keeps what it showed.
          if (now !== null && now !== drawn) draw(update.view, now);
        }
      },
    ),
  );

  ctx.commands.add({ id: "whichkey.show", label: "Show the shortcuts", keys: "Mod-Alt-k", run: () => panel.reveal() });
}
