// The right column holds panels (the backlinks, and what mods add, such as the shortcuts). Each is
// either the one that the tabs show, or stacked: shown beside the tab, always. This is the pure part:
// which panels are shown, given the panels there are and what the person chose. The window draws it
// (renderer/rightPanels.ts) and remembers it.

/** What the person chose: the tab that is selected, and the panels pinned in the stack. */
export interface PanelState {
  tab: string | null;
  stacked: string[];
}

/** Brings a state in line with the panels that exist: gone ones leave it, and there is always a tab while there are panels. */
export function reconcile(ids: readonly string[], state: PanelState): PanelState {
  const stacked = ids.filter((id) => state.stacked.includes(id));
  const tab = state.tab !== null && ids.includes(state.tab) ? state.tab : (ids[0] ?? null);
  return { tab, stacked };
}

/** The panels shown, in the panels' own order: the tab and the stacked ones. */
export function visible(ids: readonly string[], state: PanelState): string[] {
  return ids.filter((id) => id === state.tab || state.stacked.includes(id));
}

/** Makes `id` the tab. The stacked panels stay where they are. */
export function select(ids: readonly string[], state: PanelState, id: string): PanelState {
  return ids.includes(id) ? { ...state, tab: id } : state;
}

/** Pins `id` in the stack, or takes it out. */
export function toggleStack(ids: readonly string[], state: PanelState, id: string): PanelState {
  if (!ids.includes(id)) return state;
  const stacked = state.stacked.includes(id) ? state.stacked.filter((x) => x !== id) : [...state.stacked, id];
  return reconcile(ids, { ...state, stacked });
}

/** A state read back from what was stored; anything that is not one is the empty state. */
export function parse(saved: unknown): PanelState {
  const o = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  return {
    tab: typeof o.tab === "string" ? o.tab : null,
    stacked: Array.isArray(o.stacked) ? o.stacked.filter((x): x is string => typeof x === "string") : [],
  };
}
