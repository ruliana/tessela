// The contract between the Electron main process and the window. Everything the
// window knows about the notes comes through these calls; it never reads files itself.

import type { JevRequest, JevResult } from "./jev";
import type { UpdateState } from "./updates";

export type HitKind = "block" | "heading" | "page";

/** One result of `tessela query --json`. */
export interface Hit {
  kind: HitKind;
  handle: string;
  page: string;
  path: string;
  page_type: string | null;
  line: number;
  heading_path: string[];
  text: string;
  refs: string[];
  path_refs: string[];
  dates: string[];
  parent: string | null;
  /** The hit is on a `home.md` page. Absent from older `tessela` builds. */
  home?: boolean;
  /** When the hit's file was last changed, in ms since the epoch. Absent from older `tessela` builds. */
  modified?: number;
}

/** One concept from `tessela vocab --json`. */
export interface VocabEntry {
  concept: string;
  has_page: boolean;
  mentions: number;
  pages: number;
  deprecated: boolean;
  use_instead: string | null;
  note: string | null;
}

export type Severity = "error" | "warning" | "info";

/** One finding of `tessela lint --json`. `path` is relative to the bundle. */
export interface Diagnostic {
  rule: string;
  severity: Severity;
  path: string;
  line: number | null;
  message: string;
}

export interface QueryArgs {
  refs?: string[];
  any?: boolean;
  own?: boolean;
  text?: string;
  type?: string;
  page?: string;
  from?: string;
  to?: string;
  limit?: number;
}

/** A page of the bundle, from `tessela pages --json`. `path` is relative, with `/` separators. */
export interface PageEntry {
  id: string;
  path: string;
  /** What the page calls itself (front matter `title:`, else its first `#` heading, else its file name). */
  title?: string;
  type?: string | null;
}

export interface PageFile {
  path: string;
  /** False for a page that has no file yet; `text` is then a template. */
  exists: boolean;
  text: string;
  /** Hash of the text on disk, or null when the file does not exist. */
  hash: string | null;
}

export type WriteResult =
  | { ok: true; hash: string }
  | { ok: false; reason: "conflict"; diskHash: string | null };

/** What choosing a Markdown file on disk led to. */
export type OpenFileResult =
  | { kind: "canceled" }
  | { kind: "page"; path: string }
  /** The file is not under the bundle folder; `folder` is the one that holds it. */
  | { kind: "outside"; folder: string }
  /** The file is inside the bundle but is not a page the editor can open. */
  | { kind: "unsupported"; reason: string };

/** One mod found: in the app (`app`) or in the config folder's mods/ (`config`, which also replaces an app mod of the same id). */
export interface ModEntry {
  id: string;
  source: "app" | "config";
  /** Switched off in the config folder's settings.json. */
  off: boolean;
}

/** How the sidebar's Recent list is drawn: how many pages it shows, and whether journal days are among them. */
export interface RecentSettings {
  shown: number;
  dates: boolean;
}

/** How the editor behaves, from the config folder's settings.json (`{"editor": {"typewriter": true}}`). */
export interface EditorSettings {
  /** The line being written stays in one place in the window. On unless set to `false`. */
  typewriter: boolean;
  /** Where that line sits, as a fraction of the window's height from its top: 0.1 to 0.9, the golden ratio (0.618) by default. */
  typewriterLine: number;
}

/** The mods installed in the app and in the config folder (mods/<id>/main.js). */
export interface ModsInfo {
  /** The config folder: mods live in its `mods/` folder. */
  folder: string;
  /** Started with `--no-mods`: `ids` and `mods` are then empty. */
  disabled: boolean;
  /** The mods the window should load: all of them but the ones switched off. */
  ids: string[];
  /** Every mod there is, by id, with the ones switched off. */
  mods: ModEntry[];
  /** The Recent list's settings, from the config folder's settings.json (`{"recent": {"shown": 6, "dates": false}}`). */
  recent: RecentSettings;
  /** The editor's settings, from the same file. */
  editor: EditorSettings;
  /** The config folder's settings.json configures Jev: a key, a base URL, or both (`{"jev": {"key": "...", "baseUrl": "..."}}`). The key itself never reaches the window. */
  jev: boolean;
}

export interface Api {
  bundle(): Promise<string | null>;
  /** Asks for the notes folder (the bundle root) and switches to it. Returns the folder now in use. */
  chooseBundle(): Promise<string | null>;
  /** Asks for a Markdown file; the caller opens it when it is `kind: "page"`. */
  openFile(): Promise<OpenFileResult>;
  /** Makes `folder` the notes folder, e.g. after `openFile` found a file outside the current one. */
  useFolder(folder: string): Promise<string | null>;
  listPages(): Promise<PageEntry[]>;
  vocab(): Promise<VocabEntry[]>;
  query(args: QueryArgs): Promise<Hit[]>;
  lint(): Promise<Diagnostic[]>;
  /** A page without a file comes back with `exists: false` and the template for a new one. */
  readPage(path: string): Promise<PageFile>;
  /** Writes only if the file on disk still has `expectedHash` (null: must not exist). */
  writePage(path: string, text: string, expectedHash: string | null): Promise<WriteResult>;
  /** Creates a page from the template. False when the page already exists. */
  addPage(path: string, title?: string): Promise<boolean>;
  /** Opens a web or mail address in the system's own program. Other addresses are ignored. */
  openExternal(url: string): Promise<void>;
  /**
   * The title of the web page at `url` (its `<title>`), for smart paste; null when there is none, the page is
   * slow (a few seconds), or the address is not a public web page (localhost and private networks are not asked).
   */
  pageTitle(url: string): Promise<string | null>;
  /** Path of today's journal, in local time. */
  todayPath(): Promise<string>;
  /** Which mods the window should load. */
  mods(): Promise<ModsInfo>;
  /** Switches a mod off or on for the next time the window loads (kept in the config folder's settings.json). */
  setModOff(id: string, off: boolean): Promise<void>;
  /** Loads the window again (the window may not navigate by itself), so the mods are loaded afresh. */
  reload(): Promise<void>;
  /**
   * Runs a `tessela` command on the open notes folder for a mod and returns its JSON answer,
   * `{api, ok, ...}`; a failure (`ok: false`) is an answer too. The folder, `--json` and the API
   * version are added (the folder first for lint, query, index, vocab and pages, else as `--bundle`).
   * `input` goes to the command's standard input: text, or the bytes of a file (for `attach`).
   */
  cli(argv: string[], input?: string | Uint8Array): Promise<unknown>;
  /**
   * Asks Jev (TypeSafe AI's decision model) the questions of `request` with the key and address of the config folder's
   * settings.json, and answers with its typed answers, or why there are none (not configured, no network, `jevCancel`).
   * `id` names the call for `jevCancel`; use a new one for each call.
   */
  jev(id: number, request: JevRequest): Promise<JevResult>;
  /** Whether the configured Jev answers: null when Jev is not configured, else ok or why not. */
  jevCheck(): Promise<{ ok: true } | { ok: false; error: string } | null>;
  /** Stops the `jev` call with this `id`, if it is still running. */
  jevCancel(id: number): Promise<void>;
  /** Whether a newer version of the app exists, now. */
  updateState(): Promise<UpdateState>;
  /** Downloads the newer version (an AppImage); it is installed when the app restarts. */
  downloadUpdate(): Promise<void>;
  /** Restarts into the downloaded version. */
  installUpdate(): Promise<void>;
  /** Called when the update state changes. Returns an unsubscribe. */
  onUpdate(listener: (state: UpdateState) => void): () => void;
  /** Called with the paths (relative) of pages that changed on disk. Returns an unsubscribe. */
  onChanged(listener: (paths: string[]) => void): () => void;
}

declare global {
  interface Window {
    tessela: Api;
  }
}
