// An icon as an element: a glyph of the bundled symbol font (shared/icons.ts), hidden from screen readers,
// so the control that holds it names itself (aria-label or title). Its size and colour are the text's.

import { type IconName, iconChar } from "../shared/icons";
import { el } from "./dom";

export function icon(name: IconName): HTMLElement {
  const node = el("span", { class: "icon" }, iconChar(name));
  node.setAttribute("aria-hidden", "true");
  return node;
}
