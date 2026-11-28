// What the which-key panel shows, apart from the drawing: the title of each context, and the rows
// of a context set in groups (first seen first, the ungrouped keys before the groups).

import type { KeyContext, Shortcut } from "../../shared/keys";

export const CONTEXT_TITLES: Record<KeyContext, string> = {
  editing: "Editing",
  selecting: "Blocks selected",
  find: "Find box",
};

export interface Group {
  name: string;
  rows: Shortcut[];
}

/** `list` in groups, in the order each group's first key appears; keys with no group come first. */
export function grouped(list: readonly Shortcut[]): Group[] {
  const groups: Group[] = [];
  for (const row of list) {
    let group = groups.find((g) => g.name === row.group);
    if (!group) groups.push((group = { name: row.group, rows: [] }));
    group.rows.push(row);
  }
  return [...groups.filter((g) => g.name === ""), ...groups.filter((g) => g.name !== "")];
}
