// The right column's panels: the backlinks and whatever mods add with `slots.panel`. Tabs choose the
// one panel that is shown; a pin keeps a panel open beside it (the stack). Which panels are shown is the
// pure model in shared/rightPanels.ts; this draws it, keeps it in the window's storage and lets a panel
// be revealed. The panels' elements outlive the window's shell (which is built again), like the slots do.

import { type PanelState, parse, reconcile, select, toggleStack, visible } from "../shared/rightPanels";
import { el } from "./dom";
import { icon } from "./icons";

const KEY = "tessela.rightPanels";

interface Panel {
  id: string;
  title: string;
  /** What the panel shows, and keeps. */
  root: HTMLElement;
  /** What the column holds: hidden while the panel is not shown. */
  wrap: HTMLElement;
  /** What the panel is called, above it; shown only while several panels are, so that each says what it is. */
  name: HTMLElement;
}

function read(): PanelState {
  try {
    return parse(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return parse(null);
  }
}

class RightPanels {
  private panels: Panel[] = [];
  private state: PanelState = read();
  private column: HTMLElement | null = null;

  private ids(): string[] {
    return this.panels.map((p) => p.id);
  }

  /** The panel `id`, its element made once: a second `add` with the same id gives the same panel. `first` puts it before the others. */
  add(id: string, title: string, root: HTMLElement = el("div"), first = false): { root: HTMLElement } {
    const known = this.panels.find((p) => p.id === id);
    if (known) {
      known.title = title;
      known.name.textContent = title;
      if (known.root !== root) {
        known.root = root;
        known.wrap.replaceChildren(known.name, root);
      }
      this.draw();
      return known;
    }
    const name = el("div", { class: "right-panel-name" }, title);
    const panel: Panel = { id, title, root, name, wrap: el("section", { class: "right-panel" }, name, root) };
    panel.wrap.dataset.panel = id;
    if (first) this.panels.unshift(panel);
    else this.panels.push(panel);
    this.draw();
    return panel;
  }

  /** Puts the panels in `column` (the aside of the window's shell), and draws them whenever they change. */
  attach(column: HTMLElement): void {
    this.column = column;
    this.draw();
  }

  /** The ids of the panels shown, in order. */
  shown(): string[] {
    return visible(this.ids(), reconcile(this.ids(), this.state));
  }

  /** Makes `id` the tab; true when it is shown now. */
  select(id: string): boolean {
    this.change(select(this.ids(), reconcile(this.ids(), this.state), id));
    return this.shown().includes(id);
  }

  togglePin(id: string): void {
    this.change(toggleStack(this.ids(), reconcile(this.ids(), this.state), id));
  }

  /** Shows `id` as it is shown already when it is stacked, else as the tab. */
  show(id: string): void {
    if (!this.shown().includes(id)) this.select(id);
  }

  private change(next: PanelState): void {
    this.state = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // The choice just is not remembered.
    }
    this.draw();
  }

  private draw(): void {
    if (!this.column) return;
    const ids = this.ids();
    const state = reconcile(ids, this.state);
    const shown = visible(ids, state);
    for (const p of this.panels) {
      p.wrap.hidden = !shown.includes(p.id);
      p.name.hidden = shown.length < 2;
    }
    // Several panels share the column's height, each scrolling on its own (style.css).
    this.column.dataset.multi = shown.length > 1 ? "1" : "0";
    // One panel needs no tabs.
    const tabs =
      this.panels.length < 2
        ? []
        : [
            el(
              "div",
              { class: "right-tabs", role: "tablist" },
              ...this.panels.map((p) => {
                const pinned = state.stacked.includes(p.id);
                const tab = el("button", { class: "right-tab", type: "button", role: "tab", onclick: () => this.select(p.id) }, el("span", { class: "right-tab-name" }, p.title));
                tab.dataset.panel = p.id;
                tab.setAttribute("aria-selected", String(p.id === state.tab));
                const pin = el("button", { class: "right-pin", type: "button", title: pinned ? `${p.title} stays open beside the other tabs. Click to let it go.` : `Keep ${p.title} open beside the other tabs`, onclick: () => this.togglePin(p.id) }, icon(pinned ? "pinned" : "pin"));
                pin.dataset.panel = p.id;
                pin.setAttribute("aria-pressed", String(pinned));
                pin.setAttribute("aria-label", `Pin ${p.title}`);
                return el("div", { class: pinned ? "right-tab-wrap pinned" : "right-tab-wrap" }, tab, pin);
              }),
            ),
          ];
    this.column.replaceChildren(...tabs, ...this.panels.map((p) => p.wrap));
  }
}

export const rightPanels = new RightPanels();
