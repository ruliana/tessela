// What the keyboard can do, read from the keymaps themselves. A binding says in `help` what it does in
// which context, and the which-key mod lists the bindings of the editor's live keymaps (CodeMirror's
// `keymap` facet) that have something to say about the context the keyboard is in. There is no second
// list of keys: a key that is bound and described is shown, one that is not bound is not.
//
// The contexts are the places the keyboard can be in an editor: typing in the page (`editing`), blocks
// selected as blocks (`selecting`) and a field of the find box (`find`). A binding is in force in
// `editing` and `selecting` when its scope includes `editor` (the default) and in `find` when it
// includes `search-panel`, as CodeMirror's own `scope` says.

export type KeyContext = "editing" | "selecting" | "find";
export type Platform = "mac" | "win" | "linux";

/** What a binding does in a context: a label, and the label of its Shift variant when the binding has a `shift` handler. */
export type HelpEntry = string | { label: string; shift?: string; group?: string };
export type Help = Partial<Record<KeyContext, HelpEntry>>;

/** A key binding as far as this file reads one: CodeMirror's `KeyBinding`, whose `help` is added below. */
export interface Binding {
  key?: string;
  mac?: string;
  win?: string;
  linux?: string;
  shift?: unknown;
  scope?: string;
  help?: Help;
}

declare module "@codemirror/view" {
  interface KeyBinding {
    /** What the key does, by context, for the which-key panel. A binding without it is not listed. */
    help?: Help;
  }
}

/** One row of the panel: the key as parts to draw, and what it does. */
export interface Shortcut {
  /** The key as CodeMirror names it, with the platform's own spelling chosen (`Mod-Shift-g`). */
  name: string;
  /** The key as the person reads it: `["Ctrl", "Shift", "G"]`, `["⇧", "⌘", "G"]`. */
  keys: string[];
  label: string;
  group: string;
}

const MODIFIERS = ["ctrl", "alt", "shift", "meta"] as const;
type Modifier = (typeof MODIFIERS)[number];

const NAMES: Record<string, string> = {
  Escape: "Esc",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  " ": "Space",
  Space: "Space",
  PageUp: "PgUp",
  PageDown: "PgDn",
};

/** The modifiers of a CodeMirror key name and what is left, the way CodeMirror reads the name (`Mod--` is Mod and the minus key). */
function split(name: string, platform: Platform): { mods: Set<Modifier>; key: string } {
  const parts = name.split(/-(?!$)/);
  const key = parts.pop() ?? "";
  const mods = new Set<Modifier>();
  for (const p of parts) {
    const m = p.toLowerCase();
    if (m === "ctrl" || m === "control" || m === "c") mods.add("ctrl");
    else if (m === "alt" || m === "option" || m === "a") mods.add("alt");
    else if (m === "shift" || m === "s") mods.add("shift");
    else if (m === "meta" || m === "cmd" || m === "command" || m === "m") mods.add("meta");
    else if (m === "mod") mods.add(platform === "mac" ? "meta" : "ctrl");
  }
  return { mods, key };
}

const SYMBOLS: Record<Modifier, [mac: string, other: string]> = {
  ctrl: ["⌃", "Ctrl"],
  alt: ["⌥", "Alt"],
  shift: ["⇧", "Shift"],
  meta: ["⌘", "Meta"],
};

/** A key as the person reads it, in the platform's spelling: modifiers first, in one order, then the key. */
export function keyParts(name: string, platform: Platform): string[] {
  const { mods, key } = split(name, platform);
  const shown = MODIFIERS.filter((m) => mods.has(m)).map((m) => SYMBOLS[m][platform === "mac" ? 0 : 1]);
  const last = NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key);
  return [...shown, last];
}

/** The binding's key on this platform: the platform's own name when it has one. */
function nameOn(b: Binding, platform: Platform): string | undefined {
  return (platform === "mac" ? b.mac : platform === "win" ? b.win : b.linux) ?? b.key;
}

/** The name of `name` with Shift added (`Mod-g` is `Mod-Shift-g`); itself when it already has it. */
function withShift(name: string, platform: Platform): string | null {
  const { mods, key } = split(name, platform);
  if (mods.has("shift")) return null;
  return `${name.slice(0, name.length - key.length)}Shift-${key}`;
}

const inScope = (b: Binding, context: KeyContext): boolean => {
  const scopes = (b.scope ?? "editor").split(/\s+/);
  return scopes.includes(context === "find" ? "search-panel" : "editor");
};

/**
 * The shortcuts of `context` in the keymaps `layers` (what the `keymap` facet gives, in the order the
 * keys are tried): each binding that has a `help` for the context and is in force there, once per key.
 * A binding with no help for the context is skipped, so it neither shows nor hides a later one: it is
 * conditional (a key that does nothing off a heading line) or the editor's own.
 */
export function shortcuts(layers: readonly (readonly Binding[])[], context: KeyContext, platform: Platform): Shortcut[] {
  const seen = new Set<string>();
  const out: Shortcut[] = [];
  const add = (name: string, label: string, group: string) => {
    const id = split(name, platform);
    const canonical = [...MODIFIERS.filter((m) => id.mods.has(m)), id.key.toLowerCase()].join("-");
    if (seen.has(canonical)) return;
    seen.add(canonical);
    out.push({ name, keys: keyParts(name, platform), label, group });
  };
  for (const layer of layers) {
    for (const b of layer) {
      const entry = b.help?.[context];
      const name = nameOn(b, platform);
      if (entry === undefined || name === undefined || !inScope(b, context)) continue;
      const { label, shift, group } = typeof entry === "string" ? { label: entry, shift: undefined, group: undefined } : entry;
      add(name, label, group ?? "");
      const shifted = shift !== undefined && b.shift ? withShift(name, platform) : null;
      if (shifted && shift) add(shifted, shift, group ?? "");
    }
  }
  return out;
}

/** The platform the window runs on, for how keys are spelled. */
export function platformOf(userAgent: string): Platform {
  return /Mac|iPhone|iPad/.test(userAgent) ? "mac" : /Win/.test(userAgent) ? "win" : "linux";
}
