// The config folder and its settings.json: where it lives, the commented file written at the first start,
// and that the file's option list is the real one.

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { jevIn } from "../src/main/jev";
import { editorIn, listMods, recentIn, setModOff } from "../src/main/mods";
import { configFolder, installSettings, settingsFile } from "../src/main/settings";
import { parseJsonc, setJsonc } from "../src/shared/jsonc";
import { SETTING_OPTIONS, TYPEWRITER_LINE_RANGE, defaultSettingsText } from "../src/shared/settings";
import { TYPEWRITER_FRACTION, typewriterLine } from "../src/shared/typewriter";

const tmp = () => mkdtempSync(path.join(tmpdir(), "tessela-settings-"));

describe("the config folder", () => {
  it("follows the platform: ~/.config/tessela (or $XDG_CONFIG_HOME) on Linux and macOS, %APPDATA% on Windows, $TESSELA_CONFIG over all", () => {
    for (const platform of ["linux", "darwin"]) {
      expect(configFolder({}, platform, "/home/ana")).toBe("/home/ana/.config/tessela");
      expect(configFolder({ XDG_CONFIG_HOME: "/xdg" }, platform, "/home/ana")).toBe("/xdg/tessela");
      expect(configFolder({ XDG_CONFIG_HOME: "relative/dir" }, platform, "/home/ana")).toBe("/home/ana/.config/tessela");
      expect(configFolder({ XDG_CONFIG_HOME: "" }, platform, "/home/ana")).toBe("/home/ana/.config/tessela");
    }
    expect(configFolder({ APPDATA: "C:\\Users\\Ana\\AppData\\Roaming" }, "win32", "C:\\Users\\Ana")).toBe("C:\\Users\\Ana\\AppData\\Roaming\\tessela");
    expect(configFolder({}, "win32", "C:\\Users\\Ana")).toBe("C:\\Users\\Ana\\AppData\\Roaming\\tessela");
    for (const platform of ["linux", "darwin", "win32"]) expect(configFolder({ TESSELA_CONFIG: "/tmp/cfg", XDG_CONFIG_HOME: "/xdg" }, platform, "/h")).toBe("/tmp/cfg");
  });
});

describe("JSON with comments", () => {
  const key = fc.constantFrom("a", "b", "c");
  const value: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
    node: fc.oneof(
      { depthSize: "small" },
      fc.integer(),
      fc.string(), // may hold // and quotes: comments are only found outside strings
      fc.boolean(),
      fc.constant(null),
      fc.array(fc.string(), { maxLength: 3 }),
      fc.dictionary(key, tie("node"), { maxKeys: 3 }),
    ),
  })).node;
  const object = fc.dictionary(key, value, { maxKeys: 3 });

  it("reads what JSON.stringify writes, with comments and trailing commas added", () => {
    fc.assert(
      fc.property(object, (o) => {
        const text = JSON.stringify(o, null, 2).replace(/\n/g, " // note\n").replace(/([}\]])$/, ",$1 /* end */");
        expect(parseJsonc(`/* start */\n${text}`)).toEqual(o);
      }),
    );
  });

  it("sets one value by editing the text: the rest, comments included, stays", () => {
    const path3 = fc.array(key, { minLength: 1, maxLength: 3 });
    fc.assert(
      fc.property(object, path3, value, (o, keys, v) => {
        const text = `// keep me\n{ /* and me */${JSON.stringify(o, null, 2).slice(1)}`;
        const out = setJsonc(text, keys, v);
        const expected: Record<string, unknown> = structuredClone(o);
        let at = expected;
        for (const k of keys.slice(0, -1)) {
          if (typeof at[k] !== "object" || at[k] === null || Array.isArray(at[k])) at[k] = {};
          at = at[k] as Record<string, unknown>;
        }
        at[keys[keys.length - 1] as string] = v;
        expect(parseJsonc(out)).toEqual(expected);
        expect(out).toContain("// keep me\n{");
        expect(out).toContain("/* and me */");
      }),
    );
  });

  it("refuses text that is not an object", () => {
    for (const text of ["", "[1]", "{ nope", "4", "// only a comment"]) expect(() => setJsonc(text, ["a"], 1)).toThrow();
  });
});

describe("the typewriter line setting", () => {
  it("is a fraction of the window kept away from its edges, and the golden ratio for anything but a number", () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true }), (n) => {
        const line = typewriterLine(n);
        expect(line).toBeGreaterThanOrEqual(TYPEWRITER_LINE_RANGE.min);
        expect(line).toBeLessThanOrEqual(TYPEWRITER_LINE_RANGE.max);
        if (n >= TYPEWRITER_LINE_RANGE.min && n <= TYPEWRITER_LINE_RANGE.max) expect(line).toBe(n);
      }),
    );
    for (const odd of ["0.5", null, undefined, NaN, Infinity, {}]) expect(typewriterLine(odd)).toBe(TYPEWRITER_FRACTION);
  });
});

describe("the settings file written at the first start", () => {
  const optionLine = /^(\s*)\/\/ ("[^"]+": .*)$/;
  /** The file with the leading `// ` of every option line taken off: the options at their defaults, switched on. */
  const uncommented = (text: string) => text.split("\n").map((l) => l.replace(optionLine, "$1$2")).join("\n");
  const nested = (): Record<string, Record<string, unknown>> => {
    const out: Record<string, Record<string, unknown>> = {};
    for (const o of SETTING_OPTIONS) (out[o.path[0]] ??= {})[o.path[1]] = o.default;
    return out;
  };
  const withFile = (text: string) => {
    const folder = tmp();
    writeFileSync(settingsFile(folder), text);
    return folder;
  };

  it("lists every option commented out, so it settles nothing as it stands", () => {
    const text = defaultSettingsText();
    for (const o of SETTING_OPTIONS) expect(text).toContain(`// ${JSON.stringify(o.path[1])}: ${JSON.stringify(o.default)},`);
    expect(Object.values(parseJsonc(text) as object).every((group) => Object.keys(group as object).length === 0)).toBe(true);
    expect(text.split("\n").filter((l) => optionLine.test(l))).toHaveLength(SETTING_OPTIONS.length);
    expect(text.split("\n").every((l) => l.length <= 120)).toBe(true);
  });

  it("holds the defaults the program uses: switching every option on changes nothing", () => {
    expect(parseJsonc(uncommented(defaultSettingsText()))).toEqual(nested());
    const bare = tmp();
    const on = withFile(uncommented(defaultSettingsText()));
    expect(listMods(on, false)).toEqual({ ...listMods(bare, false), folder: on });
    expect(jevIn(on)).toBeNull();
  });

  it("names every option the program reads: each one, set away from its default, is seen", () => {
    const away: Record<string, unknown> = {
      "editor.typewriter": false,
      "editor.typewriterLine": 0.5,
      "recent.shown": 12,
      "recent.dates": true,
      "jev.key": "k",
      "jev.baseUrl": "http://jev.test",
      "jev.model": "m",
      "mods.off": ["a"],
    };
    expect(Object.keys(away).sort()).toEqual(SETTING_OPTIONS.map((o) => o.path.join(".")).sort()); // a new option needs a line here
    const settings: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(away)) (settings[k.split(".")[0] as string] ??= {})[k.split(".")[1] as string] = v;
    const folder = withFile(JSON.stringify(settings));
    expect(editorIn(folder)).toEqual({ typewriter: false, typewriterLine: 0.5 });
    expect(recentIn(folder)).toEqual({ shown: 12, dates: true });
    expect(jevIn(folder)).toEqual({ key: "k", baseUrl: "http://jev.test", model: "m" });
    mkdirSync(path.join(folder, "mods", "a"), { recursive: true });
    writeFileSync(path.join(folder, "mods", "a", "main.js"), "");
    expect(listMods(folder, false).mods).toEqual([{ id: "a", source: "config", off: true }]);
  });

  it("is written when missing, in a folder that need not exist yet, and never over what is there", () => {
    const folder = path.join(tmp(), "new", "tessela");
    installSettings(folder);
    expect(readFileSync(settingsFile(folder), "utf8")).toBe(defaultSettingsText());
    writeFileSync(settingsFile(folder), '{"editor": {"typewriterLine": 0.4}}');
    installSettings(folder);
    expect(editorIn(folder).typewriterLine).toBe(0.4);
    const blocked = path.join(tmp(), "file");
    writeFileSync(blocked, "");
    expect(() => installSettings(path.join(blocked, "inside"))).not.toThrow();
  });

  it("keeps its comments when the Mods panel switches a mod off", () => {
    const folder = tmp();
    installSettings(folder);
    setModOff(folder, "pages", true);
    setModOff(folder, "fold", true);
    const text = readFileSync(settingsFile(folder), "utf8");
    expect(text).toContain("Typewriter scrolling");
    expect(text).toContain('// "typewriterLine": 0.618,');
    expect((parseJsonc(text) as { mods: { off: string[] } }).mods.off).toEqual(["fold", "pages"]);
    setModOff(folder, "pages", false);
    expect((parseJsonc(readFileSync(settingsFile(folder), "utf8")) as { mods: { off: string[] } }).mods.off).toEqual(["fold"]);
  });
});
