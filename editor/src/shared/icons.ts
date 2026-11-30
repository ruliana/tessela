// The icons of the window, by name. They are glyphs of the Symbols Nerd Font (Mono) that the window
// bundles (renderer/fonts, MIT licence beside it), a font of thousands of symbols, so a new icon is one line
// here: look its code up at https://www.nerdfonts.com/cheat-sheet (the "md-" ones are Material Design) and
// name it for what it means, not how it looks.

export const ICONS = {
  pin: 0xf0931, // md-pin_outline
  pinned: 0xf0403, // md-pin
  close: 0xf0156, // md-close
  "chevron-right": 0xf0142, // md-chevron_right
  "chevron-down": 0xf0140, // md-chevron_down
  search: 0xf0349, // md-magnify
  settings: 0xf0493, // md-cog
  folder: 0xf024b, // md-folder
  page: 0xf0219, // md-file_document
  star: 0xf04ce, // md-star
  link: 0xf0337, // md-link
  calendar: 0xf00ed, // md-calendar
  plus: 0xf0415, // md-plus
  check: 0xf012c, // md-check
  tag: 0xf04f9, // md-tag
  history: 0xf02da, // md-history
  keyboard: 0xf030c, // md-keyboard
  list: 0xf0279, // md-format_list_bulleted
  image: 0xf02e9, // md-image
  warning: 0xf0026, // md-alert
} as const;

export type IconName = keyof typeof ICONS;

/** The character that draws the icon `name` in the symbol font. */
export function iconChar(name: IconName): string {
  return String.fromCodePoint(ICONS[name]);
}
