<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/tessela-mark-dark.svg">
    <img src="assets/logo/tessela-mark.svg" alt="The Tessela logo: five small tiles forming a T" width="112">
  </picture>
</p>

<h1 align="center">Tessela</h1>

<p align="center">A personal knowledge manager for humans and agents.</p>

Notes are plain Markdown in an [Open Knowledge Format](https://okf.md/) bundle,
synced with git. Rust tools lint, query and list the vocabulary of that bundle,
and import a Logseq graph. An Electron editor uses the same tools behind the
scenes.

Tessela is local first: your notes and the tools run on your own machine, with
no server. Every call goes through one small CLI, so Tessela could be rebuilt
for remote access without much work. That is not the goal of this version.

![Tessela editor showing a page and the pages that link to it](docs/screenshots/page-backlinks.png)

- [Conventions](docs/conventions.md): what Tessela adds on top of OKF.
- [Agent skill](skills/tessela/SKILL.md): how an agent should work in a bundle, and which
  changes go through the `tessela` CLI.
- [Mod-writing skill](skills/tessela-mods/SKILL.md): how to write a mod for the editor, every `ctx` hook
  and complete examples; it is also the `AGENTS.md` of the config folder.

## CLI performance

Wall time of each `tessela` command on a generated bundle of 3,000 topics (3,624 pages, about
7 KB each), release build, on a 4 vCPU Xeon at 2.3 GHz with 15 GB of RAM. Warm is a call with
the parse cache in `.tessela/` (what a person and the editor see); cold is the first call after
a bundle is opened. Cold times swing with file-system speed, so read them as a ballpark.
Edit commands change the bundle, so they are timed warm only.

| Command                                      | Cold (ms) | Warm (ms) |
| -------------------------------------------- | --------: | --------: |
| `read PAGE`                                  |         - |       2.5 |
| `blocks PAGE`                                |       3.3 |       3.0 |
| `api`                                        |         - |       2.5 |
| `schema`                                     |         - |       3.8 |
| `add NAME` (template)                        |         - |       2.6 |
| `save PAGE` (whole page)                     |         - |       3.0 |
| `save PAGE --patch`                          |         - |       3.1 |
| `attach PAGE` (10 KB file)                   |         - |       3.0 |
| `query --page`                               |      11.7 |      10.0 |
| `changes` (10 pages changed)                 |      13.9 |      12.6 |
| `surface`                                    |     1,847 |      16.6 |
| `query --words zebrafish` (rare word)        |      20.5 |      16.9 |
| `query --text zebrafish` (rare word)         |      32.7 |      18.0 |
| `query --ref #zebrafish` (rare tag)          |      24.0 |      21.1 |
| `related PAGE`                               |     1,341 |      31.8 |
| `pages`                                      |       147 |      32.6 |
| `index`                                      |     1,143 |      33.4 |
| `index --dir topics`                         |     1,132 |      34.3 |
| `index --recursive`                          |     1,139 |      37.9 |
| `watch` (until it says ready)                |         - |      40.3 |
| `lint`                                       |     1,396 |      50.8 |
| `vocab --unwritten`                          |       941 |      53.4 |
| `vocab`                                      |     1,400 |      58.9 |
| `query --task open`                          |     1,601 |      77.2 |
| `rename PAGE` (about 12 inbound links)       |         - |      80.2 |
| `move PAGE` (about 12 inbound links)         |         - |      75.3 |
| `fence` (`query --ref #rust \| head 10`)     |     1,165 |      80.4 |
| `query --from/--to` (one month)              |     1,238 |      80.4 |
| `query --meta`                               |       990 |      85.3 |
| `query --words rust cache` (common words)    |       211 |      90.9 |
| `query --ref #rust` (common tag)             |       225 |      91.1 |
| `query --type note`                          |     1,440 |     101.5 |
| `query --unlinked cache`                     |     1,115 |     194.5 |
| `remove PAGE`                                |         - |     274.8 |

`update` and `import-logseq` are not timed. Reprint the table with `cargo bench -p tessela-cli`
(it also shows 500 and 1,500 topics). Tests never gate on these times, only on work counted
(pages parsed, instructions executed); see `tests/budgets.rs`.

## Tools

```
cargo run -- lint path/to/bundle            # text output
cargo run -- lint path/to/bundle --json     # for editors and agents
cargo run -- lint path/to/bundle --strict   # warnings fail too
```

`tessela lint` exits with 1 on errors (and on warnings with `--strict`), and 2
when the folder cannot be read. Rules are in
[`crates/tessela-core/src/lint.rs`](crates/tessela-core/src/lint.rs); each one
implements the `Rule` trait, so more can be added without touching the others.

| Rule                        | Severity | Checks                                                   |
| --------------------------- | -------- | -------------------------------------------------------- |
| `okf/frontmatter`, `okf/type` | error  | Every concept file has valid frontmatter and a `type`    |
| `okf/readable`              | error    | Files are valid UTF-8                                    |
| `tessela/dates`             | warning  | Datetimes use a space instead of `T` and have an offset  |
| `tessela/journal`           | warning  | Journals are at `journals/YYYY-MM-DD.md` with that `date` |
| `tessela/vocabulary`        | warning  | Deprecated terms and aliases from `vocabulary.md`        |
| `tessela/unwritten-concept` | info     | Concepts mentioned but without a page yet                |

### Query

```
tessela query . --ref rust                       # blocks that mention #rust
tessela query . -r rust -r tessela               # ... both (use --any for either)
tessela query . -r tessela --own                 # only the block's own refs
tessela query . --text linter --type journal     # text and page type
tessela query . --from 2026-10-01 --to 2026-10-31 --json  # journal days and mentioned dates
tessela query . --page project/ --limit 20       # one page, or a folder with `/`
```

`tessela query` is the backlinks engine: ask for a concept and get everything
that mentions it. A hit has a `kind`:

- `block`: a paragraph or list item. It matches when it, one of its parent list
  items, or a heading above it mentions the concept (spec §3); `--own` turns that
  inheritance off.
- `heading`: a heading that mentions the concept. The blocks under it match as
  well, since they inherit its refs.
- `page`: a page that mentions the concept in its frontmatter, through `tags` or
  through links and `#tags` written in other frontmatter text.

Headings and pages only exist to hold references, so they are returned only when
the query names a concept with `--ref`.

A concept also matches the ones nested under it, so `--ref project` finds
`#project/tessela`. A name that a page lists in its frontmatter `aliases` finds
that page's backlinks too. A date range (`--from`, `--to`) keeps what is on
journal days in the range and anything, on any page, whose text contains a date
in the range.
Every hit has a `handle` that stays the same until the text changes, plus its
page, line, heading path, refs and parent handle. Text output is for people;
`--json` is for agents and the editor: the answer is
`{"api": 2, "ok": true, "hits": [...], "total": N}` (`vocab` answers with `concepts`,
`lint` with `diagnostics`), and `--api 2` makes the tool refuse when it speaks another version.

### Pages

```
tessela pages . --json     # every page: id, path, title, type
```

### The API

```
tessela schema             # every command, its arguments and the JSON Schema of its answer
```

### Watching

```
tessela watch . --json     # one line per burst of changes: {"event":"changed","paths":["a.md"]}
```

A read-only stream for tools that keep a view of the bundle. Hidden folders and other
files are not reported; `--poll` looks at the files instead of asking the system.

### Vocabulary

```
tessela vocab .                    # concepts by number of mentions
tessela vocab . --unwritten        # mentioned, but no page yet
tessela vocab . --prefix project/  # one namespace
tessela vocab . --min-count 3 --json
```

Lists every concept that has a page, is mentioned by a tag or link, or is
declared in `vocabulary.md`, with its mention count, how many pages mention it,
whether it has a page, and any alias or deprecation from `vocabulary.md`. Use it
to pick an existing term instead of inventing a new one.

### Changing pages

```
tessela read -b ~/notes project/tessela.md --json    # text + hash (or a template when new)
tessela add -b ~/notes "Machine Learning"            # new page from the template
tessela save -b ~/notes project/tessela.md --expect HASH < new-text.md
tessela save -b ~/notes project/tessela.md --expect HASH --patch < changes.diff
tessela rename -b ~/notes ai/llm.md Models           # tags and links that name it follow
tessela move -b ~/notes ai/models.md archive/ --dry-run
tessela remove -b ~/notes ai/old.md --expect HASH    # says who still mentions it
```

This is the one door for edits: the editor saves through it, and so should agents.
A `save` names the hash it read (`--expect`, or `new` for a page that must not exist
yet) and fails with exit code 3 and a `conflict` error when the file has changed
since, so nothing is overwritten blindly. Writes are atomic. `--patch` takes a unified
diff that must apply exactly, for fine-grained changes. `rename` and `move` rewrite
the tags and links that name the page in every page, and keep the moved page's own
relative links pointing where they did. With `--json` every answer, errors included,
is `{"api": 2, "ok": true|false, ...}`; `--api 2` makes the tool refuse when it speaks
another version. The files stay the source of truth: every call reads the disk, so
edits made with vim or git are seen. Spec §9 has the rules.

### Import from Logseq

```
tessela import-logseq ~/logseq-graph ~/notes    # writes a new bundle in ~/notes
tessela lint ~/notes                            # then check it
```

Reads a Logseq graph and writes a Tessela bundle: pages and namespaces become
files, journals become `journals/YYYY-MM-DD.md`, top-level bullets become
paragraphs with their sub-bullets as a list beneath, `[[links]]` and properties
become tags and links, and block references are inlined. It prints a report of
what it converted and what it skipped, and never writes into a folder that has
files or changes the graph. The full mapping is in spec §12.

## Editor

```
cargo build                       # the editor calls the `tessela` binary
cd editor && npm install && npm run build
npm start -- --bundle ~/notes     # or choose the notes folder from the welcome screen
```

![The journals, with each day in its own editor](docs/screenshots/journals.png)

The folder you open is the root: pages, links and tags are all relative to it. Its
name and path sit at the top of the sidebar; click it (or Ctrl+Shift+O) to switch.
Ctrl+N makes a new page and Ctrl+O opens a Markdown file.

Opens on the latest journal days, saves as you type, shows backlinks, searches the
text of your notes, lists what `tessela lint` finds, suggests existing tags, and
turns a selection into a link with Ctrl+L (Super+L on macOS), searches the pages for a link
after Ctrl+L or a single `[` and a few letters, turns selected text into a link when you
paste an address over it, gives a pasted address its page title, and pastes web pages and documents
as clean Markdown (lists keep their nesting). The **Rendered** button
(Ctrl/Cmd+Alt+M) shows the Markdown rendered and switches to the raw text only in the
block you are editing. Details are in spec §11. `npm test` runs the unit tests and `npm run e2e` drives a real window, and `npm run e2e:acceptance`
checks every feature of the editor there (`ONLY=regex` runs some of them).

The editor also has a dark theme, which follows the system until you choose one:

![The editor in the dark theme](docs/screenshots/dark.png)

The screenshots come from a small sample bundle; `npm run screenshots` in `editor/` takes them
again (`xvfb-run -a npm run screenshots` on a server).

### Mods

![A page drawn with mods: a callout, a footnote, a formula and a live list](docs/screenshots/mods.png)

The editor can be extended with mods: a folder `mods/NAME/` with a `main.js` in the config folder
(`~/.config/tessela` on Linux and macOS, `$XDG_CONFIG_HOME/tessela` when that is set, `%APPDATA%\tessela` on
Windows, or `$TESSELA_CONFIG` to point it elsewhere). Mods are trusted code (your own or audited) and load
before the first page opens.

- `--no-mods` starts without them, and a mod that throws is skipped and listed in the Mods panel.
- The config folder's `settings.json` is written at the first start, with every option commented out at its
  default and a comment above each saying what it does and what else is useful (the way Doom Emacs does it).
  It is JSON with comments: delete the leading `//` of a line to change an option. It is yours: Tessela never
  rewrites it, except that the Mods panel ("Show the mods" in the palette, Ctrl+K) keeps the list of mods it
  switches off there, with your comments left alone. Delete the file to get a fresh copy.
- The same file sets the sidebar's Recent list: `{"recent": {"shown": 6, "dates": false}}` is how many
  pages it shows (1 to 30, default 6) and whether journal days are among them (default: left out, the
  calendar has them). A new setting takes effect when the window loads again.
- `{"editor": {"typewriter": false}}` turns off typewriter scrolling (the line you write on stays in one place in the
  window; on by default), and `{"editor": {"typewriterLine": 0.5}}` moves that line: the fraction of the window's
  height from its top, 0.1 to 0.9, the golden ratio (0.618) by default, 0.5 is the middle.
- `{"jev": {"key": "..."}}` (or a `baseUrl`, see below) turns on the features that use [Jev](https://docs.typesafe.ai) (TypeSafe AI's decision
  model), today the surface mod: at a pause in your typing, the one note that bears on the paragraph appears in
  the margin, only when it is worth the interruption (Esc dismisses it, Ctrl/Cmd+Alt+Enter peeks at it,
  Ctrl/Cmd+Alt+I links it). `baseUrl` (default `https://api.typesafe.ai`) and `model` (default `jev-latest`) point
  it at another service that speaks the same API, OpenRouter for one. A proxy that holds the key itself needs
  only `{"jev": {"baseUrl": "https://proxy.example"}}`: the calls then carry no key. With neither a key nor a
  `baseUrl` every Jev feature is off. When either is set, Tessela checks once at startup that the service
  answers and says so in the sidebar if it does not (unreachable, refused key, not found).
- The whole API is in the [mod-writing skill](skills/tessela-mods/SKILL.md).

```js
// mods/stamp/main.js
export default function (ctx) {
  ctx.commands.add({
    id: "stamp", label: "Stamp the page", keys: "Mod-Alt-j",
    run: ({ view }) => view.dispatch({ changes: { from: view.state.selection.main.head, insert: "STAMPED" } }),
  });
  ctx.slash.add({ label: "Signature", text: "-- me" });
  ctx.editor.extend(ctx.cm.view.EditorView.editorAttributes.of({ "data-mine": "yes" }));
  const n = ctx.settings.get("runs") ?? 0;            // kept with the window's settings
  ctx.cli(["vocab"]).then((r) => console.log(n, r.concepts.length));  // any tessela command, on the open folder
}
```

A command with the id of a built-in one takes its place. Notes change only through `ctx.cli`
(`save`, `rename`, ...), so the hash check and atomic writes always apply.

Mods can also draw on the window and hear what happens in it:

```js
ctx.ui.dialog({ title, content: node, actions: [{ id: "ok", label: "Go", primary: true }] }).closed  // the id pressed, or null
ctx.ui.toast("Saved somewhere", { label: "Undo", run })      // a note in the sidebar, with a button
ctx.slots.add("page-menu", { label: "Do it…", run: ({ path }) => {} })  // the ⋯ menu in a page's head
ctx.events.on("title-edited", ({ path, from, to }) => {})    // also page-opened, page-saved, changed
ctx.pages.current(); ctx.pages.moved(from, to)               // the page shown; after a rename, move or delete
ctx.pages.open("notes/idea.md", 12)                          // show a page (at a line), as a link would
ctx.fences.add("tessela", async ({ body, path }) => node)    // draw what is under a closed ``` fence of that info string
ctx.slots.mount("sidebar").root                              // an element in the sidebar, above the recent pages
ctx.slots.panel({ id: "mine", title: "Mine" }).root          // a panel of the right column with its own tab (pin it to stack)
ctx.keys.shortcuts(view.state, ctx.keys.context(view.state)) // the keys of the context the keyboard is in, from the live keymaps
ctx.backlinks.add(async ({ path }) => ({ node, first: true, taken: [handle] }))  // a group in the backlinks of the open page
```

#### The mods that come with the editor

The app's own features are mods too (`editor/src/mods/NAME/main.ts`, built to `dist/mods`), and a mod
of the same name in the config folder replaces them. None of them writes anything on its own: notes
change only through `tessela save` and its relatives.

| Mod          | What it does                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------- |
| `pages`      | Renames, moves and deletes the open page, after showing what will change.                          |
| `fold`       | Folds and zooms blocks; the folds are kept in its settings, by page, never in the notes.            |
| `live-lists` | Draws the `tessela` fences of the conventions as rows under the fence.                             |
| `unlinked`   | Lists the places that name the open page in plain words, with a Link button.                       |
| `agenda`     | Turns `- [ ]` items and the dates in them into a "Due" group and a month strip.                    |
| `outline`    | Lists the headings of the open page and moves a section with Alt+Up and Alt+Down.                  |
| `search`     | Replaces the sidebar search: words, phrases, `#tag`, `type:`, `in:`, `from:` and `to:`.             |
| `related`    | A "Related" group: the concepts mentioned together with the open page, and the home pages' trail.  |
| `properties` | Takes over the title and the row of properties at the top of a page.                               |
| `changes`    | The "Changes" row: what differs between the notes and git, block by block.                         |
| `new-page`   | Asks for a name and a type when you make a page, from the bundle's `templates/NAME.md`.             |
| `gfm-extras` | Draws GitHub-flavored Markdown the editor did not: callouts, footnotes, math and Mermaid.          |
| `peek`       | Shows what a link, a `#tag` or a date points to in the right column, without leaving the page.     |
| `attach`     | Stores a file pasted or dropped into a page with `tessela attach` and links it at the cursor.      |
| `folders`    | The "Folders" row: one folder at a time, with its `home.md`, sub-folders, pages and journal days.  |
| `favorites`  | Pages marked as favorites, listed in the sidebar above Recent; kept in its settings, never in the notes. |
| `which-key`  | A "Keys" panel in the right column: the shortcuts of the context you are in (editing, blocks selected, the find box).   |

##### `pages`

Renames, moves and deletes the open page ("Rename page…", "Move page…" and "Delete page…" in the
palette and in the page's ⋯ menu), shows what will change first, and offers to rename the file when
its title was edited.

##### `fold`

Folds and zooms (Ctrl+Up and Ctrl+Down, Ctrl+Alt+Right and Left; see conventions §11). It keeps which
blocks are folded in its settings, by page, and never in the notes.

##### `live-lists`

Draws the ```` ```tessela ```` fences of the conventions (`tessela fence`) as rows under the fence, asks
again when the notes change, and opens the page of a row when it is clicked. Nothing it draws is
written to the page.

##### `unlinked`

Lists, under the backlinks, the places in other pages that name the open page in plain words
(`tessela query --unlinked`), each with a Link button that writes the link through `tessela save`. It
draws into `ctx.slots.mount("side-bottom")`, the element below the backlinks.

##### `agenda`

Turns plain `- [ ]` items and the dates written in them into an agenda:

- A journal day lists the open tasks that name it in a "Due" group at the top of its backlinks (today
  also lists the overdue ones).
- Ticking a task on its tile is written as a one-line patch through `tessela save --patch`.
- A month strip in the sidebar marks the days that have a file and the days that are only mentioned.

##### `outline`

- Lists the headings of the open page as a group at the top of its backlinks. A click puts the cursor
  on one; it is drawn from the saved page, so it follows once the page is saved.
- Adds "Go to heading" to the palette.
- Alt+Up and Alt+Down on a heading line move its section (what is under it, down to the next heading
  of its level) past the neighbour of the same level, without moving it out of its parent.

##### `search`

Replaces the search under the sidebar's search box (through `ctx.override.add("search", ...)`). Words
in any order, "quoted phrases", `#tag`, `type:`, `in:`, `from:`/`to:` and a bare `YYYY-MM-DD` become
one `tessela query`; page titles and headings are searched with the text, the command is shown, and
"Keep as live list" puts it in the open page as a ```` ```tessela ```` fence.

##### `related`

A "Related" group in the right column, in place of a graph (from `tessela related`):

- The concepts mentioned together with the open page, most often first, each with its reason
  ("together in 7 blocks on 3 pages") and a click to open its page.
- The home pages that lead to it, as a trail with the root's first.

Nothing is written.

##### `properties`

Takes over the title and the row of properties at the top of a page (through
`ctx.override.add("properties", { draw })`, which is handed the page's `props` and returns the
element to show):

- A click on the type offers the types the notes use, and on a tag the vocabulary (with Remove);
  "+ tag" adds one.
- "Change date" takes a date or a datetime with its offset (and the `/` menu's Today, Tomorrow,
  Yesterday and Now); any other plain value is typed over.
- A change rewrites that one key of the front matter and keeps every other byte, in the quoting the
  value already had. It is saved through `tessela save --expect`, so a page that changed meanwhile is
  never overwritten.
- A key written across several lines, or with a comment, is left to "Edit properties".

##### `favorites`

Marks pages as favorites: "Toggle favorite" in the palette (Ctrl/Cmd+Alt+F) and in the page's ⋯ menu,
and the star beside a favorite takes it off. Favorites are listed in the sidebar above Recent, in the
order they were marked, and do not count against the number of recent pages shown. The marks are the
window's, kept in the mod's settings by notes folder, so nothing is written to the notes. A favorite
follows its page when the editor renames or moves it (the `page-moved` event) and goes when the editor
deletes it; a page removed some other way (an agent, git) is hidden until it is back.

##### `which-key`

A "Keys" panel in the right column (palette: "Show the shortcuts", Ctrl/Cmd+Alt+K) that lists the
shortcuts of the context the keyboard is in: typing in a page, blocks selected as blocks (select
mode), or a field of the find box; the keys that work everywhere are listed under them. The list is
read from the editor's live keymaps: a key binding says what it does in its `help` (`{ editing,
selecting, find }`), and a mod's command with `keys` is listed under its label, so nothing is kept in
a second list. The right column has tabs once it has two panels (Backlinks and Keys), and a **pin** on
each tab keeps a panel open beside the one the tabs show; the choice is kept by the window.

##### `changes`

The "Changes" row in the sidebar: what differs between the notes and git (the last commit, or any
revision typed in, `ORIG_HEAD` for before the last pull), block by block, from `tessela changes`.

- Each change is kept (hidden, nothing written; the window remembers) or put back (the page is saved
  again without it through `tessela save`).
- A new page can be deleted and a deleted one written again.

##### `new-page`

Takes the place of the window's name box for New page (Ctrl+N, the sidebar button, the palette). It
asks for a name and a type, the types being the bundle's `templates/NAME.md` with "Page" first, and
makes the page with `tessela add NAME --type TYPE`. A mod's command with the id `new-page` replaces it.

##### `gfm-extras`

Draws the GitHub-flavored Markdown the editor did not:

- `> [!NOTE]` (also TIP, IMPORTANT, WARNING, CAUTION) as a callout.
- Footnotes: `[^1]` as its number, numbered by first use, with the note as its tooltip; a click goes
  to the definition and back.
- `$x$` inline math and `$$` blocks, and ```` ```math ```` and ```` ```mermaid ```` fences as formulas
  and diagrams under the source.

Where the cursor is, the Markdown shows as written, and nothing it draws is written to the page, so the
page reads the same on GitHub. KaTeX (as MathML, so no fonts) and Mermaid are loaded the first time a
page has one. Its palette commands are "Copy link to this heading" (`[Text](/page.md#anchor)`, which
the editor follows), "Copy as quote" (the selection, or the line, as a quote with a link to its page)
and "Insert footnote"; the `/` menu has Callout, Math block and Diagram.

A mod can hand `ctx.editor.extend` a function instead of an extension, to be called for each editor
with `{ path }`, the page that editor shows.

### Packaging the app

To build an app that carries its own `tessela` binary:

```
cd editor
npm run package        # installer for this OS in editor/release/
npm run package:dir    # just the unpacked app, for trying it
```

That gives an AppImage and a deb on Linux and a dmg on macOS. The
[Release workflow](.github/workflows/release-editor.yml) builds all of them (Linux, and macOS
for Apple silicon and Intel): run it from the Actions tab, or push a tag such as
`v0.1.0` (matching `editor/package.json`) to attach them to a GitHub release. The
macOS app is not signed with an Apple certificate, so the first time, open it with
right-click, Open, or run `xattr -dr com.apple.quarantine /Applications/Tessela.app`.

On Linux the app looks for a newer release when it starts. An AppImage shows "Update" in
the sidebar: one click downloads it, and it takes over when the app restarts. A deb is only
told that a newer version exists, with a link to it. macOS builds do not check yet (they are
unsigned). Start with `--no-update` to skip the check.

## Releases

Pushing a tag like `v0.1.0` builds the `tessela` command line tool for Linux
(x86-64, static) and macOS (Apple silicon and Intel) and attaches
`tessela-<tag>-<target>.tar.gz` files, with checksums, to the GitHub release.
The workflow can also be run by hand from the Actions tab for an existing tag.

An installed `tessela` updates itself: `tessela update` downloads the newest release
for its platform, checks it against the published checksum and replaces the binary
(`--check` only says whether there is one; `--json` works as everywhere). The copy that
comes inside the editor is updated with the editor.

## Development

```
cargo fmt --all
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

`cargo test` includes property tests (`proptest`) and a fuzz test of the command line
(`crates/tessela-core/tests/props_*.rs`, `crates/tessela-cli/tests/fuzz.rs`). They run a
bounded pass with a fixed seed, so a failure is the same on every run. To look further, or to
replay a failure, set the number of cases and the seed:

```
TESSELA_FUZZ_CASES=5000 TESSELA_FUZZ_SEED=42 cargo test --workspace
```

The editor has the same kind of tests (`fast-check`, in `editor/test/props.*.test.ts`) and
reads the same two variables: `TESSELA_FUZZ_CASES=5000 TESSELA_FUZZ_SEED=42 npm test`.
