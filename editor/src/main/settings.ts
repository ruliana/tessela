// The config folder and its settings.json (JSON with comments; every option is in shared/settings.ts).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { parseJsonc, setJsonc } from "../shared/jsonc";
import { defaultSettingsText } from "../shared/settings";

/**
 * The config folder, by the platform's convention. `$TESSELA_CONFIG` wins (that is how a mod is tried
 * without touching the real folder). Else `$XDG_CONFIG_HOME/tessela` or `~/.config/tessela` on Linux and
 * macOS, and `%APPDATA%\tessela` on Windows.
 */
export function configFolder(env: { TESSELA_CONFIG?: string | undefined; XDG_CONFIG_HOME?: string | undefined; APPDATA?: string | undefined }, platform: string, home: string): string {
  if (env.TESSELA_CONFIG) return path.resolve(env.TESSELA_CONFIG);
  if (platform === "win32") return path.win32.join(env.APPDATA || path.win32.join(home, "AppData", "Roaming"), "tessela");
  // The XDG rule: a relative $XDG_CONFIG_HOME is not valid and is ignored.
  const base = env.XDG_CONFIG_HOME && path.posix.isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : path.posix.join(home, ".config");
  return path.posix.join(base, "tessela");
}

/** The settings file of a config folder. */
export function settingsFile(folder: string): string {
  return path.join(folder, "settings.json");
}

/** The object under `name` in settings.json; empty when the file is missing or unreadable, or `name` is not an object. */
export function settingsSection(folder: string, name: string): Record<string, unknown> {
  try {
    const all = parseJsonc(readFileSync(settingsFile(folder), "utf8")) as Record<string, unknown> | null;
    const section = all?.[name];
    return typeof section === "object" && section !== null && !Array.isArray(section) ? (section as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Writes the settings file, every option commented out at its default, when the folder has none. A file
 * that is there is never touched, and a folder that cannot be written is not worth stopping the editor for.
 */
export function installSettings(folder: string): void {
  try {
    if (existsSync(settingsFile(folder))) return;
    mkdirSync(folder, { recursive: true });
    writeFileSync(settingsFile(folder), defaultSettingsText(), { flag: "wx" });
  } catch {
    // Nothing to do: the file is a help, not a need.
  }
}

/**
 * Sets one option in settings.json and keeps the rest of the file, comments included. A missing file
 * starts from the commented default; a file that cannot be read is left as it is and the call fails: it is
 * the person's.
 */
export function setSetting(folder: string, keys: string[], value: unknown): void {
  const file = settingsFile(folder);
  let text = defaultSettingsText();
  if (existsSync(file)) text = readFileSync(file, "utf8");
  let next: string;
  try {
    next = setJsonc(text, keys, value);
  } catch (e) {
    throw new Error(`settings.json cannot be read (${e instanceof Error ? e.message : String(e)}); fix or remove it first`);
  }
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, next);
}
