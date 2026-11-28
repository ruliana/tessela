// Mods live in the config folder, as mods/<id>/main.js. This finds them and serves their files
// to the window (the window imports them from `tessela-mod://mods/<id>/main.js`).

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { EditorSettings, ModEntry, ModsInfo, RecentSettings } from "../shared/api";
import { recentCount } from "../shared/nav";
import { typewriterLine } from "../shared/typewriter";
import { jevIn } from "./jev";
import { setSetting, settingsSection } from "./settings";

const MOD_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function isModId(id: string): boolean {
  return MOD_ID.test(id);
}

/** The ids of the folders in `dir` that have a main.js. */
function modsIn(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && isModId(e.name) && existsSync(path.join(dir, e.name, "main.js")))
      .map((e) => e.name);
  } catch {
    return []; // No mods folder: no mods.
  }
}

/** The ids switched off in the config folder's settings.json (`{"mods": {"off": [...]}}`); none when it is missing or unreadable. */
function offIn(folder: string): string[] {
  const off = settingsSection(folder, "mods").off;
  return Array.isArray(off) ? off.filter((id): id is string => typeof id === "string") : [];
}

/** The Recent list's settings in the config folder's settings.json: `shown` from 1 to 30 (else 6) and `dates` (journal days included; else left out). */
export function recentIn(folder: string): RecentSettings {
  const saved = settingsSection(folder, "recent");
  return { shown: recentCount(saved.shown), dates: saved.dates === true };
}

/** The editor's settings in the config folder's settings.json: `typewriter` is on unless it is `false`, `typewriterLine` is the golden ratio unless it is a number. */
export function editorIn(folder: string): EditorSettings {
  const saved = settingsSection(folder, "editor");
  return { typewriter: saved.typewriter !== false, typewriterLine: typewriterLine(saved.typewriterLine) };
}

/**
 * The mods: the app's own (`bundled`, a folder of mod folders) and every folder in the config
 * folder's mods/ that has a main.js, by name. A mod of the config folder replaces the app's with the
 * same name. `ids` are the ones to load, which leaves out those switched off; nothing is loaded when
 * mods are off altogether.
 */
export function listMods(folder: string, disabled: boolean, bundled?: string): ModsInfo {
  const recent = recentIn(folder);
  const editor = editorIn(folder);
  const jev = jevIn(folder) !== null;
  if (disabled) return { folder, disabled, ids: [], mods: [], recent, editor, jev };
  const own = new Set(modsIn(path.join(folder, "mods")));
  const off = new Set(offIn(folder));
  const mods: ModEntry[] = [...new Set([...(bundled ? modsIn(bundled) : []), ...own])]
    .sort()
    .map((id) => ({ id, source: own.has(id) ? "config" : "app", off: off.has(id) }));
  return { folder, disabled, ids: mods.filter((m) => !m.off).map((m) => m.id), mods, recent, editor, jev };
}

/** Switches a mod off or on in the config folder's settings.json, which keeps whatever else it holds (see `setSetting`). */
export function setModOff(folder: string, id: string, off: boolean): void {
  const now = new Set(offIn(folder));
  if (off) now.add(id);
  else now.delete(id);
  setSetting(folder, ["mods", "off"], [...now].sort());
}

/** The file a mod asked for, or an error when it is not inside that mod's own folder. */
export function resolveModFile(folder: string, id: string, rel: string, bundled?: string): string {
  if (!isModId(id) || rel === "" || rel.includes("\0") || path.isAbsolute(rel)) throw new Error(`not a mod file: ${id}/${rel}`);
  const own = path.resolve(folder, "mods", id);
  const base = bundled && !existsSync(path.join(own, "main.js")) ? path.resolve(bundled, id) : own;
  const full = path.resolve(base, rel);
  if (path.relative(base, full).startsWith("..")) throw new Error(`outside the mod: ${id}/${rel}`);
  return full;
}

/** `argv` as a list of strings starting with a command name, or an error. */
export function cliArgv(argv: unknown): string[] {
  if (!Array.isArray(argv) || argv.length === 0 || !argv.every((a) => typeof a === "string")) throw new Error("cli: argv must be a list of strings");
  if (!/^[a-z][a-z-]*$/.test(argv[0] as string)) throw new Error(`cli: not a command name: ${String(argv[0])}`);
  return argv as string[];
}

/** The first line of the AGENTS.md the app writes: while it is there, the app keeps the file up to date. */
export const AGENTS_MARKER = "<!-- The Tessela editor rewrites this file at every start while this line is here. Delete the line to keep your own changes. -->";

/** The guide for agents: the mod-writing skill without its front matter. */
export function agentsText(skill: string): string {
  return skill.replace(/^---\n[\s\S]*?\n---\n+/, "");
}

/**
 * Puts the guide for writing mods in the config folder as AGENTS.md, so an agent started there knows
 * how. A file the person has taken over (no marker) is never touched, and a folder that cannot be
 * written is not worth stopping the editor for.
 */
export function installAgents(folder: string, text: string): void {
  const file = path.join(folder, "AGENTS.md");
  const wanted = `${AGENTS_MARKER}\n\n${text}`;
  try {
    const current = existsSync(file) ? readFileSync(file, "utf8") : null;
    if (current === wanted || (current !== null && !current.startsWith(AGENTS_MARKER))) return;
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, wanted);
  } catch {
    // Nothing to do: the guide is a help, not a need.
  }
}
