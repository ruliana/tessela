// Every option of the config folder's settings.json, with its default and what it does. This list is what
// the first-start settings file (`defaultSettingsText`) is made from, so an option is documented where it
// is declared; the readers in main/ take their defaults from it too, and a test keeps both in step.

export interface SettingOption {
  /** Group and name: `editor.typewriter` is `{"editor": {"typewriter": ...}}`. */
  path: [group: string, name: string];
  default: unknown;
  /** What it does and what else is useful, one comment line each. */
  help: string[];
}

/** The typewriter line, as a fraction of the window's height from its top, never closer to an edge than this. */
export const TYPEWRITER_LINE_RANGE = { min: 0.1, max: 0.9 } as const;
/** The golden ratio (1/φ, 0.618): the line is 61.8% of the way down the window and 38.2% is left below it. */
export const DEFAULT_TYPEWRITER_LINE = 0.618;

export const SETTING_OPTIONS: SettingOption[] = [
  {
    path: ["editor", "typewriter"],
    default: true,
    help: [
      "Typewriter scrolling: while you type or move with the keys, the window scrolls so that the line you are",
      "on stays in one place. false lets the text stay where it is until the cursor reaches an edge.",
    ],
  },
  {
    path: ["editor", "typewriterLine"],
    default: DEFAULT_TYPEWRITER_LINE,
    help: [
      "Where the typewriter line sits, as a fraction of the window's height from its top (0.1 to 0.9).",
      "  0.618  the golden ratio, a little below the middle: room above for what you just wrote (the default)",
      "  0.5    the exact middle, as in the typewriter modes of iA Writer and Emacs's centered-cursor-mode",
      "  0.333  a third from the top: more room below the line, less text above it (Tessela 0.5.0)",
    ],
  },
  {
    path: ["recent", "shown"],
    default: 6,
    help: ["How many pages the sidebar's Recent list shows, from 1 to 30."],
  },
  {
    path: ["recent", "dates"],
    default: false,
    help: ["true puts journal days in the Recent list too. By default they are left out: the calendar has them."],
  },
  {
    path: ["jev", "key"],
    default: "",
    help: [
      "Your Jev key (TypeSafe AI's decision model, https://docs.typesafe.ai). Jev is on when this or baseUrl is",
      "set, and it powers the surface mod: the one note that bears on the paragraph you are writing, in the margin.",
      "With neither set, every Jev feature is off. When it is on, Tessela checks at startup that the service answers.",
      "The key stays in the main process and never reaches the window.",
    ],
  },
  {
    path: ["jev", "baseUrl"],
    default: "",
    help: [
      "The address of the service. Empty means https://api.typesafe.ai. Set it for another service that speaks the",
      "same API (OpenRouter is \"https://openrouter.ai/api\" with a model such as \"typesafe/jev-1.14\"), or for a proxy",
      "that holds the key itself: the address alone turns Jev on and the calls then carry no key.",
    ],
  },
  {
    path: ["jev", "model"],
    default: "jev-latest",
    help: ["The model to ask. Only another service (see baseUrl) needs this changed."],
  },
  {
    path: ["mods", "off"],
    default: [],
    help: [
      "The ids of mods that are switched off, for example [\"gfm-extras\"]. The Mods panel (Ctrl+K, \"Show the mods\")",
      "keeps this list for you. Your own mods live in this folder's mods/ folder.",
    ],
  },
];

/** The text of the settings file written at the first start: every option commented out at its default. */
export function defaultSettingsText(): string {
  const lines = [
    "// Tessela settings. This is JSON with comments: // and /* */ are allowed, and so are trailing commas.",
    "//",
    "// Every option is listed below, commented out, at its default value. To change one, delete the leading",
    "// \"// \" of its line and edit the value. A change takes effect the next time the window loads: restart Tessela,",
    "// or use \"Apply and reload\" in the Mods panel (Ctrl+K, \"Show the mods\").",
    "//",
    "// The file is yours. Tessela writes it once, when it is missing, and afterwards only the Mods panel changes",
    "// it (the list of mods switched off), keeping everything else as it is. Delete it to get a fresh copy that",
    "// lists the options of the version you run.",
    "{",
  ];
  const groups = [...new Set(SETTING_OPTIONS.map((o) => o.path[0]))];
  groups.forEach((group, g) => {
    if (g > 0) lines.push("");
    lines.push(`  ${JSON.stringify(group)}: {`);
    const options = SETTING_OPTIONS.filter((o) => o.path[0] === group);
    options.forEach((o, i) => {
      if (i > 0) lines.push("");
      for (const h of o.help) lines.push(`    // ${h}`.trimEnd());
      lines.push(`    // ${JSON.stringify(o.path[1])}: ${JSON.stringify(o.default)},`);
    });
    lines.push("  },");
  });
  lines.push("}", "");
  return lines.join("\n");
}
