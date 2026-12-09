# Tessela conventions

Status: draft v0.1 · Date: 2026-10-27

A Tessela knowledge base is a plain [OKF v0.2](https://okf.md/) bundle. OKF is the
contract: there is no server, and every tool (linter, query, vocabulary, editor)
reads and writes the same Markdown files. This document lists the conventions
Tessela adds on top of OKF. They are all additive, so any OKF consumer can still
read a Tessela bundle, and a plain Markdown viewer still shows something sensible.

Sync is done with git. Tessela is local and single-user.

## 1. Layout

```
my-notes/
├── home.md               # optional: where reading starts, see below
├── vocabulary.md         # optional, see §8
├── journals/
│   └── 2026-10-27.md     # one file per day, see §6
├── machine-learning.md   # concept pages, anywhere in the tree
├── project/
│   └── tessela.md
├── assets/               # attachments: images, PDFs, other files
└── .tessela/             # rebuildable caches and indexes; gitignored
```

- `index.md` and `log.md` are reserved by OKF and are never concept pages.
  Tessela does not generate or keep them: a listing of a folder is a query, so
  `tessela index` computes it on demand (§10). A hand-written `index.md` or
  `log.md` is still fine, and OKF consumers that want one can have it written
  with `tessela index --write`. A root `index.md` is also the one place OKF lets a
  bundle declare its version (`okf_version: "0.2"`); a bundle without one is read
  as the version the tool understands.
- `home.md` is reserved by Tessela, see below.
- `assets/` at the root holds attachments that pages link to. `tessela lint` skips
  everything under it, Markdown files included, because an attachment is a file
  as it arrived (an export, a pasted document), not a note written to these rules.
- Everything under `.tessela/` can be deleted at any time. Tools rebuild it from the
  Markdown files. It is never committed.
- `.tessela/cache/` holds the parse cache: one file per page with what the parser made of it,
  so a call that reads the bundle checks each file's size and modification time and parses
  only the ones that changed. It makes no difference to any answer. Entries from another
  build of the tool, damaged ones, and those for a file changed in the last two seconds are
  ignored and rebuilt; `TESSELA_NO_CACHE=1` makes a call neither read nor write it. The folder
  carries its own `.gitignore`.
- `.tessela/cache/summary.dat` holds the summary `tessela surface` looks things up in: for
  every page its title and aliases, which concepts each block mentions, the uncommon words
  it uses and the days written in its open tasks, turned inside out so that a call reads
  almost no page. Like the page entries it is checked against each file's size and
  modification time, and never changes an answer: pages that differ from it are read again,
  and with many of them (over 64) it is made anew.

### Home pages

Every folder, the root included, can have a `home.md`: the hand-written page
where reading starts. It is the first level of progressive disclosure and says
how to use that part of the notes: house rules, tools, the important pages, and
links to the `home.md` of deeper folders or to other guides such as `AGENTS.md`.
Anyone, human or agent, reaches it on purpose; nothing is merged or inherited
from the home pages above it, and tools never write it.

- It has `type: home`, so it is valid OKF (§2). `tessela lint` warns when a
  `home.md` has another type.
- It is an ordinary page of the graph, not hidden: the links, tags and
  headings in it are references like any other (§4).
- A link from a home page says "this page matters". Backlinks from home pages
  come first, the most specific folder's first, and clients mark them (§5). The
  other backlinks follow, most recently changed first.
- `home` is not a name for a concept. The Logseq importer writes a page called
  "Home" as `home-page.md` (§12).
- A computed index (`tessela index`) lists everything; a home page is the
  curated short list. Use the first to find, the second to start.

## 2. Pages

A page is an OKF concept file: UTF-8 Markdown with YAML frontmatter.

- `type` is required (OKF). Tessela uses `concept` for ordinary pages and `journal`
  for daily pages. Other OKF types (`howto`, `reference`, `decision`, ...) are fine.
- `title`, `tags`, `timestamp` and the other OKF recommended fields are used as
  OKF defines them. Frontmatter `tags` apply to the page, not to each block.
  Tags and concept links written in other frontmatter text (a `description`, for
  example) are references of the page too.
- Unknown frontmatter keys are preserved on every write.
- Line endings are LF. Files end with a single newline.

## 3. Blocks

A page body has two kinds of node: **sections** and **blocks**. Both are derived from the
CommonMark structure of the body; nothing about them is stored in the file. The editor's
page model uses the same words and is checked against what `tessela blocks` prints (§10).

A heading is a *section*: it owns everything below it, up to the next heading of the same
or a higher level (or the end of the page), blocks and deeper sections alike. A section is
not a block, but it holds references (§5), and its refs apply to every block in it. A `#`
line inside a list item or a quote is text of that block, not a heading.

A *block* is the unit that queries return. Each has a **kind**:

| Markdown element                          | Block?                                           | Kind        |
| ----------------------------------------- | ------------------------------------------------ | ----------- |
| Top-level paragraph                       | Yes                                              | `paragraph` |
| List item, at any depth                   | Yes: its own text, not its children              | `item`      |
| Top-level code fence or indented code     | Yes                                              | `code`      |
| Top-level quote                           | Yes                                              | `quote`     |
| Top-level quote that starts `> [!NOTE]`   | Yes (also TIP, IMPORTANT, WARNING, CAUTION, alone on its line) | `callout` |
| Top-level table                           | Yes                                              | `table`     |
| Top-level HTML block                      | Yes                                              | `html`      |
| Code fence, quote or callout inside an item | A child block of that item                     | `code`, `quote`, `callout` |
| Table or HTML block inside an item        | Part of that item's text                         |             |
| Paragraph, table or HTML after a nested list or a child block, inside an item | A block of its own, a child of that item | |
| Line that starts with one emoji and a space (`🔥 text`) | A classified item, see below                     | `item`      |
| List item that starts with `[ ]` or `[x]` | A task: its block has `task: open` or `done`; the box is not part of the text | |
| Heading                                   | Not a block: a section (above) and a backlink holder (§5) |      |
| Frontmatter                               | Not a block; it belongs to the page and can be a backlink (§5) | |

Each block in the index carries:

- **page**: the concept ID of its file (OKF: path without `.md`).
- **kind**: one of the kinds above.
- **line** and **end line**: where it starts and where it ends, 1-based and inclusive, counted
  in the file (front matter included). A block ends where everything it owns ends: an item
  after its last nested item or child block, a paragraph after the list it owns (below). Blank
  lines after the last line are not part of it. A child always lies inside its parent, and
  sibling blocks do not overlap.
- **parent**: the enclosing list item, or the paragraph that owns the list the block starts
  (below). Nested lists form a tree, as in Logseq, and a fence, quote or callout in an item is
  a child of the item just like a nested item.
- **section**: the heading whose section the block is in, the nearest one above it.
- **heading path**: the headings above it, for display and search context.
- **refs**: the concepts the block itself mentions (§4).
- **path refs**: its own refs plus the refs of every ancestor list item and of
  every heading in its heading path. Queries match on path refs by default, so a
  child bullet shows up under its parent's tag, as in Logseq, and a paragraph
  shows up under a tag in the heading above it. An "own refs only" option exists.

A heading carries its **line**, its **end line** (the last line of its section: a heading with
nothing under it ends on its own line) and its parent heading.

### Outlines: a paragraph with a list beneath it

A list that starts on the line right after a paragraph, with no blank line
between them, belongs to that paragraph. Its top-level items are children of the
paragraph, so they inherit its refs, just like children of a list item. A blank
line between them keeps them apart. This is the shape of an outline: each
top-level point is a paragraph, and its sub-points are the list beneath it.

```markdown
Idea about #tessela
- detail about indexing #rust
  - and a note on it

Another thought
```

Here both list items match `#tessela`; "Another thought" does not. Only a
paragraph owns a list this way, not a heading or another list.

### Lists: bullet, ordered and classified

An item says which kind of list it is in (`list`) and its `marker` as written. A bullet
list (`-`, `*`, `+`) is `bullet` and a numbered one (`1.`, `12)`) is `ordered`; the marker
is `-` or `3.`, and the number is not part of the item's text, so renumbering does not
change a handle.

A line that starts, in the first column of the page, with **one emoji, a space and some
text** is an item of a `classified` list, and its `marker` is the emoji. Consecutive such
lines are one list. The emoji has to be a picture of its own: a Unicode emoji, a flag, a text
symbol followed by U+FE0F (`⚠️`, `❤️`), a skin tone or a joined sequence (`👨‍👩‍👧`). `©`, `❤`
without U+FE0F, two emoji, or an emoji with no space after it are text. An emoji after a
bullet (`- 🔥 x`) is text of the bullet.

- A classified item ends at the next classified line, at a blank line, or at a line that
  starts another block. The lines after its first one that are not blank belong to it (text
  is a lazy continuation, like a paragraph's), and an indented list under it is its children.
  A list that is not indented is a list of its own. A blank line ends it: an indented
  paragraph after one is a paragraph of its own, and so is a nested list that continues
  after a blank line (the parser reads that one as a single list and puts both in the item,
  the editor ends the item at the blank line; do not write it).
- A classified line after a paragraph, with no blank line, interrupts it, and the items
  are children of that paragraph, like any list beneath it (above).
- Only at the top of the page. In a list item, a quote, a callout or a footnote an emoji at
  the start of a line is text.
- A classified item has no task box: `🔥 [ ] x` is text.

The editor draws the emoji in the column of a bullet and hangs the lines of the item under
its text; the emoji is never hidden.

### Block handles

Tools need to point at a block ("edit this one") without storing IDs in files. A
handle is the page ID plus a hash of the block's normalized text (trimmed, with
inner whitespace collapsed), plus an ordinal when identical blocks repeat in a
page. The hash is the first 8 hex characters of the BLAKE3 hash of that text, and
the `.N` ordinal starts at the second identical block:

```
journals/2026-10-27#9f2c41d0
journals/2026-10-27#9f2c41d0.2
```

Handles appear only in indexes and tool output, never in the Markdown. An edit
that targets a handle whose hash no longer matches fails instead of touching the
wrong text. There is no transclusion: blocks show up elsewhere only through
queries over their tags and links.

## 4. References: tags and links

Tags and links share one concept namespace. `#machine-learning` and
`[Machine learning](/machine-learning.md)` both reference the concept
`machine-learning`.

### Tags

- Syntax: `#` followed by letters, digits, `_`, `-` or `/`, e.g. `#rust`,
  `#project/tessela`. A `/` maps to a folder: `#project/tessela` is the concept at
  `project/tessela.md`.
- A tag ends at whitespace or punctuation. `#` at line start followed by a space is
  a heading, not a tag. Tags inside code spans, code fences and indented code blocks are ignored, and so is a
  `#` that is escaped (`\#x`) or written as an entity (`&#35;x`). A tag
  must contain a letter, so `#12` is not a tag, and `#` inside a word or URL
  (`a#b`, `https://x.org/#top`) does not start one.
- Matching is case-insensitive. Tools write tags in lowercase.
- Multi-word concepts use a link (below), or a hyphenated tag.

### Links

- Concept links are standard Markdown links with bundle-relative targets, as OKF
  recommends: `[Machine learning](/machine-learning.md)`. Relative targets
  (`./other.md`) also resolve to a concept.
- The link target need not exist. OKF tolerates broken links, and Tessela uses them
  on purpose: a concept can be mentioned before anyone writes its page. The linter
  reports these as "mentioned, not written yet", never as errors.
- Links to URLs or non-Markdown files are ordinary links, not concept references.
- `[[wikilinks]]` are not part of the format. The Logseq importer converts them.

### Concept names and file names

A concept name becomes a file name by lowercasing it and replacing runs of
whitespace with `-`. Letters outside ASCII are kept. "Machine Learning" becomes
`machine-learning.md`. The page's `title` keeps the original spelling.

## 5. Aggregation and backlinks

Logseq's "linked references" are a query, not file content. "Everything that
references `foo`" comes from `tessela query --ref foo`. The editor shows those
results under the page `foo`, or as the whole page when `foo.md` does not exist
yet. Nothing is written back to disk, so aggregation never causes git churn.

Anything that can hold a reference is found, so the result is a full set of
backlinks. A hit is one of:

- a **block** that mentions the concept, itself or through a parent list item or
  a heading above it (§3);
- a **heading** that mentions it. The blocks under the heading are hits too,
  since they inherit its refs; a client can tell them apart by the hit's kind;
- a **page** that mentions it in its frontmatter: `tags`, or tags and concept
  links in other frontmatter text (§2).

Headings and pages only exist to hold references, so they are returned only when
a concept is asked for.

Backlinks from a home page (§1) come first, the most specific folder's home first,
and each such hit has `home: true`. The rest come most recently changed first,
by the modification time of the page's file (each hit carries it as `modified`,
in milliseconds since the epoch); a page's own hits stay in document order. A link
from a home page is how the notes say a page is important, so a client shows these
first and marks them.

A search for words (`--text` or `--words`, with `--meta` to include titles) puts
page hits first, then heading hits, then blocks, so a page with the words in its
title comes before a paragraph that only mentions them. Each group keeps the
order it had.

## 6. Journals

- One file per day at `journals/YYYY-MM-DD.md`.
- Frontmatter: `type: journal`, `title` and `date` both set to the day.
- The day is a concept like any other: link to it with
  `[2026-10-27](/journals/2026-10-27.md)`.

```markdown
---
type: journal
title: "2026-10-27"
date: "2026-10-27"
---

Planned the Tessela tools with #agents in mind.

- Read the [OKF spec](https://okf.md/spec/) #okf
  - Concepts are files; blocks are ours to define
```

## 7. Dates and times

- Date: `YYYY-MM-DD`, e.g. `2026-10-27`.
- Datetime: ISO 8601 with a space instead of `T`, and a required UTC offset:
  `2026-10-27 14:30:00-03:00` (or `Z` for UTC). This is valid RFC 3339. Seconds
  may be omitted when written by hand; tools always write them.
- Tools read either separator but always write the space form.
- In frontmatter, tools write dates and datetimes as quoted strings, so YAML
  libraries that auto-convert timestamps don't reformat them on round-trip.

## 8. Vocabulary

The vocabulary is whatever exists: every concept with a page, plus every concept
referenced by a tag or link. `tessela vocab` lists them with counts, so humans and
agents can pick an existing term instead of inventing a new one.

An optional `vocabulary.md` adds guidance. It is a convention, not a schema:
tools respect it when present, and nothing is rejected because of it.

```markdown
---
type: vocabulary
title: Vocabulary
terms:
  ml:
    use: machine-learning
  todo:
    status: deprecated
    note: "Use #task instead."
---
```

- `use` marks an alias. Tools suggest the preferred term, and the linter can
  warn.
- `status: deprecated` keeps a term listed but warns when it is used.
- Quote any value that contains `#`, since an unquoted `#` starts a YAML comment.

## 9. Writing files

Several writers can touch the bundle at once (the editor, agents, people with a text
editor or git). The files are the source of truth, so nothing is cached: every
operation reads the disk.

Edits go through one door, the `tessela` edit commands (§10), which the editor and
agents share. Its rules:

- A write names the content hash of the page it was based on (`--expect HASH`, or
  `new` for a page that must not exist). If the file on disk has another hash, the
  write fails with a `conflict` error that carries the hash now on disk, and nothing
  is written. A caller starts from `tessela read` and, after a conflict, reads again
  and redoes its change.
- Writes are atomic: write a temporary file in the same folder, then rename it. A
  new page is created with a hard link, so two writers cannot both create it. (An
  existing page is checked and then replaced; a writer that slips in between those
  two steps in the same instant is not detected.)
- An edit changes only what it targets. `save --patch` applies a unified diff that
  must match exactly; the rest of the file is preserved byte for byte, including
  frontmatter keys the tool does not know.
- `rename` and `move` change the page's concept, so they rewrite the tags and links
  (inline and reference-style) that name it, in the frontmatter `tags` and text and
  in every block of every page, never in code. The moved page's own relative links
  are rebased so they still reach the same files. Folders and nested concepts are
  separate pages and do not move. What cannot be rewritten (a link written with
  escapes) is left alone and reported as a warning.
- `remove` needs the hash too, and reports the pages that still mention the page
  (a link to a missing page is allowed, §4).
- Anyone may still edit the Markdown directly. That is safe because the tool checks
  the disk on every call; the hash only protects writers that go through the tool.
- The editor watches the bundle for changes and reloads open pages.

## 10. Tools

All tools are Rust binaries built on one shared core library. Each has a
human-readable output and a `--json` output, which the editor and agents use. Every
`--json` answer, from every command, is an object with `"api": N` and `"ok": true`; lists
sit under a name (`hits` and `total` for `query`, `concepts` for `vocab`, `diagnostics`
for `lint`). A failure is `{"api": N, "ok": false, "error": {"code", "message"}}` with
exit code 2 (3 for a `conflict`; `lint` keeps 1 for findings, and `ok` stays true then).
Every command takes `--api N` for the version the caller was written for.

- `tessela lint`: OKF conformance plus Tessela rules (dates, tags, vocabulary, home pages).
  Rules are pluggable, so semantic rules can be added later.
- `tessela query`: the backlinks engine. Asking for a concept returns everything
  that mentions it, as hits of three kinds: `block`, `heading` (a heading that
  mentions it; the blocks under it match too) and `page` (frontmatter `tags`, or
  tags and links in other frontmatter text). Headings and pages are returned only
  when a concept is asked for. Other filters: text, page type, page or folder, and
  date range. Refs match path refs unless `--own` is given (§3). A date range
  keeps what is on journal days in the range and anything, on any page, whose
  text contains a date in the range (§7). A concept also matches the ones nested
  under it: `#project` matches `#project/tessela`, but not `#projector`. A name
  that a page lists in its frontmatter `aliases` also matches that page's ID, so
  `--ref <alias>` finds the page's backlinks, plus the blocks that use the alias
  itself. It does not work the other way: `--ref <page>` does not find blocks that
  use one of its aliases.
  `--task open|done|any` keeps only checkbox items (§3), so a task is a plain `- [ ]` and its
  due date is a date written in it: `--task open --to 2026-11-15` lists what is open on
  journal days up to the 15th or names a date up to it. Hits carry `task`.
  `--text PHRASE` may be given several times (every phrase must be in the block) and
  `--words "a b c"` needs each word, in any order. `--meta` also searches what is not block
  text: page titles and every front matter value (`role`, `team`, tags...), which come
  back as `page` hits, and headings, as `heading` hits.
  `--unlinked CONCEPT` finds text that names a concept without linking it: blocks that
  write the page's title, one of its aliases or a `vocabulary.md` term that says `use:` it
  as plain words, and do not already reach it through a tag or link, their own or inherited
  (§3). Code, links, tags and web addresses are not searched, nor is the concept's own page.
  Only blocks are returned, newest page first, and each has `mentions`: `text`, `line`,
  `column` (bytes into the file line, absent when the line could not be placed) and the
  `link` that would replace the words (`[ML](/machine-learning.md)`). A client turns a
  mention into a reference with a `save --patch`.
  Hits carry `line`, `end_line` (the last line of the block and what it owns, or of a heading's
  section) and, for a block, its `block_kind` (§3).
- `tessela blocks PAGE`: the shape of one page, for clients that need the whole structure and
  not only what matches (the editor's page model is tested against it). It prints `headings`
  (each with `level`, `line`, `end_line` of its section, `parent` and `handle`) and `blocks`
  (each with `kind`, `line`, `end_line`, `parent`, `section`, `text`, `task`, `handle` and, for an item,
  `list` (`bullet`, `ordered` or `classified`) and its `marker` as written: `-`, `3.`, `🔥`) in
  document order, with `parent` and `section` as handles (§3). It takes `--bundle`, `--json` and
  `--api` like the edit commands.
- `tessela index`: what a folder holds, as an OKF `index.md` (§6 of OKF):
  sub-folders, then the folder's own pages (its `home.md` first) with their
  `description` or first line, then its journal days, newest first. It prints to
  stdout (`--json` gives the same as data; `--dir` picks a folder; `--recursive`
  lists every page below the folder, sub-folders included, as one flat list) and
  writes nothing. `--write` writes an `index.md` into the root and every folder for
  bundles read by tools that do not compute listings. Generated files carry a
  marker line; one that does not (a hand-written `index.md`) is kept unless
  `--force` is given.
  For a folder page, the listing also names the folder's `home` (its `home.md`) and the
  `links`: the existing pages that home page links to or tags, in the order it first
  mentions them (for the root these are the pinned pages), and each sub-folder says
  whether it has a `home` of its own (`has_home`).
- `tessela read | add | save | rename | move | remove`: the edit commands (§9), with
  `attach` below. They
  take the bundle with `--bundle DIR` (default `.`) and the page as a path relative to
  it, with or without `.md`. `add` and the targets of `rename` and `move` take a name
  the way a person writes it (`Machine Learning` becomes `machine-learning.md`, §4);
  `index.md` and `log.md` are refused as names (§1). `save` reads the new text, or with
  `--patch` a unified diff, from stdin (or `--file`). `rename` keeps the folder; `move`
  takes a folder ending in `/` or a path. `rename` and `move` accept `--dry-run`.
  With `--json` the answer is `{"api": N, "ok": true, ...}`, and a failure is
  `{"api": N, "ok": false, "error": {"code", "message"}}` with the exit code 3 for a
  `conflict` and 2 for any other error. Error codes: `conflict`, `not-found`, `exists`,
  `invalid-path`, `invalid-patch`, `invalid-input`, `api-mismatch`, `io`. The `api`
  number is the version of this contract (command names, arguments and JSON); callers
  pass `--api N` for the version they were written for, and the tool refuses on a
  mismatch. `tessela api` prints it. Any change to command names, arguments or JSON bumps it
  (2: every answer got the `api`/`ok` envelope). The operations are written against a `PageStore`
  in `tessela-core`, so a bundle kept elsewhere (remote, database) needs a new store,
  not new callers.
- `tessela pages`: every concept page, sorted by path, with its `id`, `path`, `title` and
  `type`. The title is what the page calls itself: its frontmatter `title`, else its
  first `#` heading, else its file name with the dashes turned into spaces. Reserved
  files (`index.md`, `log.md`) and hidden folders are not pages.
- `tessela fence`: runs a live list. A page may hold a code fence with the info string
  `tessela` whose body is one read-only command (`query`, `index`, `vocab` or `lint`, with
  the bundle left out), optionally followed by filters:

  ````markdown
  ```tessela
  query --ref project/tessela --type journal | rg -v draft | sort -r | head 5
  ```
  ````

  The editor draws the rows under the fence and never writes them into the page, so a
  page stays plain Markdown that shows a command anyone can read. `tessela fence` reads the
  body on stdin (or `--file`) and prints one line per row, `path:line:text` as `rg` prints it;
  with `--json` the answer is `{"api": N, "ok": true, "command": "query", "rows": [{"text",
  "source"}]}`, where `source` is the hit, page, concept or finding the line came from, and
  `null` once a filter has rewritten the line so that its `path:line:` start is gone. A page
  can arrive by `git pull` or from an agent, so the line never reaches a shell or a real
  program. The filters are built into tessela: `rg [-i -v -F -w -e PATTERN]`,
  `sed 's/re/new/[gi]'` and `sed '/re/d'` (`\1` and `&` in the replacement), `sort [-r -n -u]`,
  `uniq [-c]`, `head [-n] N` and `wc [-l|-w|-c]`. Patterns are Rust regular expressions;
  words are split like a shell's (`'...'`, `"..."`, `\`) but nothing is expanded, and a pipe
  may be broken over lines after a `|`. Anything else (`awk`, `sed -i`, `index --write`, a
  folder in the command) is refused with the `invalid-input` error.
- `tessela attach PAGE`: stores a file in `assets/` for a page to link to. The bytes come
  from stdin or `--file`, the kind from `--ext`, the file's name or the first bytes (png,
  jpg, gif, webp, pdf, svg); `.md` is refused, since that would be a page. The file is named
  after the page plus a short hash of its content (`assets/project-tessela-9f2c41d0a1b2.png`
  for `project/tessela.md`), so the same file attached twice for the same page is one file.
  The answer has `path`, `link` (what a page writes: `![description](/assets/...)`), `hash`,
  `size` and `created`. It takes `--bundle`, `--json` and `--api` like the edit commands. The
  page need not exist yet. `tessela lint` reports attachments no page mentions as
  `tessela/unused-attachment` (informational).
- `tessela watch`: a read-only stream of the pages that change on disk, for clients that
  keep a view of the bundle (the editor). With `--json` it prints one JSON line per
  event: `ready` (with the `mode`, `native` or `polling`), `changed` (the `paths` of the
  pages that were created, changed or removed, sorted, a moment after the last change, so
  a burst is one line), and `mode` when it switches between the system's watcher and looking
  at the files every few seconds (the system can run out of watchers; it is tried again
  every minute). `--poll` always looks at the files, for folders the system cannot watch.
  Hidden folders and files that are not Markdown are not reported. `--exit-on-stdin-close`
  ends it when its caller goes away. It is not a server: saves stay one call each.
- `tessela schema`: the whole API as one JSON document, for clients in any language: each
  command with its arguments (from the command line parser) and its answer as JSON Schema
  (from the types that print it), the envelope, the failure shape and the exit codes. A test
  checks that real answers validate against it and that every command describes its
  answer, so it cannot drift from the tool.
- `tessela changes [--since REV]`: what differs between the notes on disk and git, so "what
  changed while I was away" has an exact answer. `REV` is any git revision (default `HEAD`,
  the last commit; `ORIG_HEAD` is where the last pull or merge started from). It reads git
  (`diff`, `show`, `ls-files`) and writes nothing, and needs the bundle to be in a git
  repository (a folder of a larger one sees only its own pages). The answer lists the pages
  that were `added`, `modified` or `deleted` (with `hash`, to base a patch on) and for each
  the `changes`: `added`, `removed` or `changed` units, where a unit is a block, a heading
  or the `properties` (front matter). A change has `handle`, `heading_path`, `line`, `text`
  and `raw` (the source lines) as they are now, and for a `changed` one `old_text`,
  `old_line` and `old_raw`, which is what a client needs to keep a change or put the old
  text back with `save --patch`. A removed unit has the line it had before. This is the
  honest form of OKF's `log.md`: computed when asked, never a file.
- `tessela related NAME [--limit N]`: related pages in place of a graph. `together` lists the
  concepts most often mentioned together with the page or concept (`concept`, its `page`
  if it has one, `blocks`, `pages`, `properties`, and a `reason` such as `together in 7
  blocks on 3 pages`): blocks that mention both (inherited references count, as in
  §3), and pages whose properties do, a page tagged with the concept included. Its own
  aliases and the concepts nested under it or above it are not listed. `chain` is the home
  pages that lead to the page (§1), the root's first: a shortest path of links from the root
  `home.md` through home pages (`chain_by: "links"`), or else the home pages of the folders
  around it (`"folders"`). Computed on demand, nothing is written.
- `tessela surface PAGE (--at LINE | --whole) [--text TEXT] [--limit N]`: what the notes have to say about
  the thought being written, for a client that shows the right note at the right moment (a
  live loop calls it at each pause, so it is built to answer in about 15 ms at 3,000 pages).
  The thought is the block at `LINE` (the innermost one; a blank line takes the block above,
  or the heading when there is none) with its parent items and headings, answered as `at`
  (`kind`, `line`, `end_line`, `text`, `heading_path`, `refs` with the inherited ones, `handle`).
  `--text` (or `-` for stdin) gives the block as the writer has it when the file is behind;
  a page that does not exist yet then works too. `candidates` (about 20, best first, `total`
  before `--limit`) each have `source`, a `reason` for a person, a `score` (0 to 1, only
  comparable within a source), `kind` (`block`, `heading` or `page`), `page`, `path`, `title`,
  `line`, `end_line`, `handle`, `heading_path`, an `excerpt`, the `link` that would point at
  its page, and `task`. The sources are `backlink` (pages that mention this page or one of its
  aliases, a home page's first, then the newest), `related` (blocks that mention concepts the
  thought mentions, the rarer the concept the stronger), `unlinked` (pages whose title, alias
  or `vocabulary.md` term is written in the thought without a link, with the `mention`:
  `text`, `from` and `to` in `at.text`), `words` (the block that uses the most of the thought's
  uncommon words, one per page) and `agenda` (open tasks due within three days of a date the
  thought writes). The thought itself, the blocks that contain it or that it contains, and the
  page as a candidate for itself are never listed. It does not decide whether to show
  anything: that is for the client. `--whole` (instead of `--at`) takes the page as the thought:
  `at.kind` is `page`, `at.text` is the page's text (or `--text`), `at.refs` every concept it
  mentions, and no block or heading of the page is a candidate. It is what "read next" asks.
- **Templates.** A page `templates/NAME.md` with `type: template` describes the pages of
  type `NAME`: the front matter keys they should have and their starting text, headings
  included. `add NAME-OF-PAGE --type NAME` (and `read` of a page that does not exist yet)
  starts from it: the `type` line becomes `NAME`, the `title` line the page's title, in a
  journal the `date` line the day, and everything else is copied as it is. A journal day
  uses `templates/journal.md` and `home.md` uses `templates/home.md`; a type with no
  template (or a file that is not marked `type: template`) starts as the built-in page.
  `tessela index --dir templates` lists what a bundle has. Templates are not notes: queries
  (unless they ask for `--type template`), the vocabulary, related pages and the linter's
  semantic rules skip them, and only their OKF conformance is checked. `tessela lint` warns
  (`tessela/template-keys`) when a page lacks a key its template has: like `vocabulary.md`, a
  template guides and never rejects.
- `tessela vocab`: the tags and concepts that exist (pages, tags, links and
  `vocabulary.md` terms), with mention counts, page counts and the
  `vocabulary.md` guidance.

## 11. Editor

An Electron editor (in `editor/`, TypeScript, CodeMirror 6) that uses the same
tools as everyone else: it runs `tessela query --json` and `tessela vocab --json`
and `tessela lint --json` with `--api` (the binary comes from `$TESSELA_BIN`, then the one
packaged with the app, then `target/{release,debug}`, then `PATH`). It reads and
saves pages with `tessela read` and `tessela save` (§9, §10), one call per read and per
save, so it follows the same rules as agents; it lists the pages with `tessela pages` and
follows changes with `tessela watch`, so it reads nothing from the folder itself.

- The root is the folder it opens: `--bundle PATH`, or the last one used, or the one
  chosen in the window (the folder button at the top of the sidebar, Ctrl+Shift+O, or
  the welcome screen when there is none yet). Everything is relative to that folder:
  page paths, links, tags and what `tessela` is run on. Files outside it are not seen.
  The sidebar always shows its name and full path.
- It opens a bundle on the journals: today
  and the latest earlier days stacked, each one editable, with "Older days" for more.
  A journal file is only created on the first edit.
- Edits are saved after a short pause with `tessela save --expect HASH`, where HASH
  is the hash the editor last read (§9). The save is refused when the file on disk is
  another one; the editor then offers to load the disk version or to overwrite it.
  A tool too old to have these commands, or one with another `api` number, makes
  saving fail with a message that says so.
- It watches the bundle: pages changed by other programs are reloaded, unless
  there are unsaved edits, which count as a conflict.
- The right panel shows the backlinks of the open page (`query --ref PAGE`; for a
  journal, also anything that mentions its date), grouped by page. Groups from a
  home page (§1) come first, the most specific folder's first, with a "Home" tag
  and a tinted background. The other groups follow, the most recently changed page first.
- "New page" (Ctrl+N) asks for a name, where `/` makes folders, and for a type, and creates
  the file at once (typing the name in the search box and pressing Enter also opens the
  page, but its file only appears on the first edit). The types are "Page" (the default) and one
  for each template of the bundle (§10), listed with the template's description; the up and down
  keys in the name choose one. The page is made by `tessela add NAME --type TYPE`, so it
  starts from the template. A name that exists opens that page, whatever the type chosen. "Open file…"
  (Ctrl+O) picks a Markdown file; one inside the root opens as a page (reserved files
  like `index.md` too), and one outside it offers its folder as the new root instead.
- The search box filters page names and also searches the text of the notes
  (`query --text`); Enter creates the page named by what was typed.
- The sidebar lists what `tessela lint` reports as errors or warnings (not the
  informational "unwritten concept" findings), each one a jump to its file and line.
- What the tools can find is coloured, so it is clear what is queryable: tags
  (also the `tags` of the front matter), links to concepts, links to other files,
  and dates and datetimes (only real ones, as in §7). A tag or concept link whose
  concept has no page yet is shown dashed and italic. Tags and dates inside code are
  not coloured, since `#include` is not a tag. Front matter is highlighted as YAML,
  and fenced code blocks in the language they name.
- `#` and `](` suggest existing concepts from the vocabulary. Ctrl/Cmd-click on a tag
  or a concept link opens its page, which is created from a template when new.
- A date (or datetime) leads to that day's journal the same way: Ctrl/Cmd-click where
  the text is typed, a plain click where it is drawn (rendered text, table cells, the
  date in a page's properties, the backlink tiles). A day without a file opens empty
  and gets its file on the first edit. Dates in code or in web addresses are left alone.
- HTML is never drawn, except an allowlist (`ALLOWED_HTML` in `editor/src/shared/html.ts`,
  one line each, so it grows by adding a line here and there). Today it holds `&nbsp;`
  (a no-break space) and `<br>`, `<br/>`, `<br />` (a line break, with no attributes), so a table cell can
  hold several lines. A table's cells are drawn from their text, so anything not on the
  list is shown as typed there (`<b onclick=x>` is those characters, never an element).
  In code spans and outside tables the text is not drawn from HTML at all and shows as typed.
- A table column whose delimiter has no colon (`---`) and whose cells are all numbers (`93`, `-1.5`, `$1,200`, `12%`)
  is drawn right-aligned; `:---` and `:-:` are kept as written. The file is not changed by drawing it.

### Typewriter scrolling

While you type or move with the keys, the window scrolls so that the line you are on stays at the golden
ratio from the bottom (about 62% of the way down). In select mode the selected blocks come into view from
their start instead: on that line, or higher when their end would fall out of the window. A click or a
drag never moves the text. It is on by default and the config
folder's `settings.json` turns it off: `{"editor": {"typewriter": false}}` (read when the window loads).
`{"editor": {"typewriterLine": 0.5}}` moves the line to a fraction of the window's height from its top
(0.1 to 0.9; 0.618 is the default, 0.5 the middle).

### Surfacing notes while you write (Jev)

With a Jev key or `baseUrl` in the config folder's `settings.json` (`{"jev": {"key": "..."}}`; `model` is
optional, see the README) the `surface` mod brings the one note that matters to the paragraph you are
writing. At a pause (600 ms with no key pressed, the end of a sentence, or Enter; never on a keystroke) it
runs `tessela surface` for the block under the cursor, asks Jev typed questions about each candidate (does
it answer this, contradict it, say it already, how close is the topic) and about the paragraph (does it hold
a task or a date, what the writer is doing), and shows a note only when its worth (the probability that it is
useful times what it is worth: a contradiction counts for more than a neighbour) beats the cost of
interrupting, which rises with typing speed and halves at the end of a paragraph. One new card for each
paragraph, level with it in the right margin (the text never moves); a card stays until its worth falls to
70% of the cost. Ctrl/Cmd+Alt+Enter peeks at the note, Ctrl/Cmd+Alt+I inserts its link at the cursor, Esc
dismisses it for good. A key typed cancels the call in flight, and an answer for older text is dropped. When
nobody has typed for six seconds, the results go to the right column ("Worth a look") in place of the
margin. Jev's answers are kept for the session by the paragraph's text and the note's handle; nothing is
written to the notes. Without Jev configured (no key and no `baseUrl`) the mod does nothing at all.

The bar learns from what you do. Each question that can raise a card (says otherwise, answers this, already
written, overlaps, same topic, near a date) has one threshold, a number from 0.5 to 2 that starts at 1: a
card comes in when its worth beats the cost of interrupting times that number. Opening or peeking at a note
lowers it a little, linking it lowers it more, dismissing it raises it, and a card that goes away without
being touched (the cursor moved on, or six quiet seconds sent it to the right column) raises it a very little.
Opening or linking from the right column counts too. Each step moves the number part of the way to the
end it points to, so it settles where your habits are. The numbers are in the window's settings for the
mod (like the folds), not in the notes and not in the config folder.

**Read next.** In the same mod, when the cursor is in the last line of a page, or the last line is in view
(a page of at least 40 words), it waits (0.7 s after the view arrives, 4 s after an edit), asks
`tessela surface --whole` for the notes that bear on the page, keeps one for each page, and asks Jev two
questions about each: is it the natural note to read next (a score, "not worth it" to "the natural one") and
does this page already say everything it says. A note ranks by the first times the chance that it is not
the second; the best two or three that rank at "a good note to read next" or above are listed under the
last line, a block after the text, so nothing above it moves. Nothing is listed when none is good enough. It
leaves the page when the cursor and the view leave its end; answers are kept by what the page says and the
note's handle. Without Jev configured it does nothing.

### Editing keys

| Keys                          | What it does                                                          |
| ----------------------------- | --------------------------------------------------------------------- |
| Tab                           | Paragraph becomes a list item; an item nests under the one before it   |
| Shift+Tab                     | Nested item moves out; a top-level item becomes a paragraph again      |
| Alt+Up / Alt+Down             | Move the block, with what it owns (a heading takes its section), past its neighbour |
| Esc, then Esc again           | Select the block at the cursor, then (if it owns any) the block with its children, then the one around it each time: parent item, list, section, the whole page (the page is its blocks, not its front matter). Like expand-region in Emacs: a block with no children has one step. A zoom is a limit: nothing outside it is selected. With nothing left to widen Esc does nothing; it never leaves focus mode |
| Shift+Esc (select mode)       | Give back one step of what Esc took in, as far as the block Esc began on (the block the cursor was in, or the one Up or Down last stopped at) |
| Up / Down (select mode)       | Select the block before or after, in reading order, among the blocks that are shown, always the deepest one: code blocks, quotes and tables are blocks too, a heading is its own line, and what a fold hides or a zoom leaves out is skipped. A block is selected as its own text, without the blocks nested in it (Esc takes them in): Down on a parent goes into its first child, and Up goes to the last block above and never selects it with all its children |
| Shift+Up / Shift+Down (select mode) | Take in the next block in that direction (a list at the top of a page or a section in one step); from a block that is its own text, what it owns first; past the last (or first) block of an item, the item itself; with the selection taken in the other direction, give a block back |
| Shift+click (select mode)     | Take in everything from the selection to the block clicked |
| Enter (select mode)           | Edit, with the cursor at the end of the selected blocks (nothing is added) |
| Shift+Enter                   | Open a line above the cursor (above the first selected block in select mode) and edit it: another item above an item, a blank-line-separated paragraph above the first line of a block, a plain line inside one |
| Space, Left (select mode)     | Edit, with the cursor at the start of the selected blocks              |
| Right (select mode)           | Edit, with the cursor at the end of the selected blocks                |
| Any character (select mode)   | Edit, typing it at the start of the selected blocks                    |
| Backspace, Delete (select mode) | Remove the selected blocks, with the blank lines that went with them; the next block is selected (the one before, at the end of the page) |
| Tab, Shift+Tab, Alt+Up / Alt+Down (select mode) | The same edits, on the selected blocks, which stay selected |
| Ctrl+D (select mode)          | Copy the selected blocks under themselves and select the copy          |
| Ctrl+C / Ctrl+X (select mode) | Copy or cut the whole blocks, as Markdown                              |
| Ctrl+Enter (select mode)      | Tick or untick every selected item (a plain item becomes a task)       |
| Ctrl+Up / Ctrl+Down           | Fold, or open, the block at the cursor (in select mode, the selected blocks); pressed again, the block around it |
| Ctrl+Alt+Right / Left         | Zoom in on the block at the cursor, or back out one level              |
| Ctrl+.                        | Focus mode: hide the panels and dim all but the block the cursor is in (only this key, or its button, leaves it; Esc never does) |
| Ctrl+Shift+.                  | Switch focus mode between the block and the sentence (a paragraph or item's own text, cut at `.` `!` `?`), turning it on when it was off |
| Ctrl+B, Ctrl+I, Ctrl+E        | Bold, italic, code (the word at the cursor when nothing is selected)   |
| Ctrl+Shift+X                  | Strikethrough                                                         |
| `*` `_` `~` `(` `[` `{` `"` `` ` `` | Typed over a selection, surround it; brackets close themselves   |
| Paste a URL over a selection  | Makes a link of the selection                                         |
| Paste a URL on its own        | The address, then `[page title](address)` when the title arrives      |
| Paste from a web page or an office program | Markdown: marks, links, headings, lists, code, tables; a column of numbers gets `---:` |
| Ctrl+Enter                    | Tick or untick a task; makes a task of an item or a paragraph         |
| `/`                           | Menu: headings, lists, tasks, quote, code, table, dates, link, tag     |
| Ctrl+F                        | Find in the page                                                      |
| Ctrl+H, Ctrl+Shift+H          | Find and replace in the page                                          |

Esc leaves the cursor in *select mode*: whole blocks are selected (a run of neighbours under one
parent; a block alone is its own text first, and each one with what it owns once Esc takes that in), they
are drawn as Markdown, like the blocks without the cursor, and the keys above act on what is selected. The
only ways back to editing are Enter, Shift+Enter, Space, Left, Right, typing a character, removing the last
block, and anything that moves the selection or changes the text on its own, a click above all. Esc is
taken in this order: a menu or popup that is open, then widening the selection; with nothing to widen it
does nothing.

Fold and zoom change what the editor shows, never the page. A heading folds its section (up
to the next heading as high or higher), a list item folds what is nested in it and its wrapped
lines, and a paragraph folds the list it owns. A fold leaves a chip with the number of lines it
hides, and a click on the chip or on the chevron in the margin opens it. The palette has "Fold
the page to level 1, 2 or 3" and "Unfold the whole page"; a level counts headings and nested
items alike. Folds are kept with the window's settings, per notes folder and page, never in the
notes or in `.tessela/`, so folding shows up in no diff and is not shared. A fold is remembered
by the block's first line (and which of its kind that is on the page): when that line changes,
the block opens. Zoom shows one block with what it owns, a heading with its whole section, and
draws the way back above it: the page, the headings and items around the block, each a click
to go there. While zoomed, select all takes the block and nothing outside it can be edited.
Zoom is not remembered.

On macOS, Ctrl above is Cmd. Tab, Shift+Tab and Alt+Up/Down keep their usual
behaviour inside front matter and fenced code. Blocks are the ones of §3: a
paragraph owns the list directly under it, and an item owns the items nested in it.
Where a block begins and ends is decided once, by the CommonMark reading of the page, so a
paragraph after a blank line is never part of the list item above it unless it is indented to
the item's text. The one departure from CommonMark: there are no setext headings (a line of
`---` or `===` under text), only `#` headings, so text typed on the first line of a page, in
front of the front matter, cannot turn the YAML into a heading. The caret also stays out of
the front matter drawn as a title: a click on it goes to the text, an arrow key up into it
goes to the first property.

### Smart link: Ctrl+L (Super+L on macOS)

| Selection                                   | Result                  | Cursor            |
| ------------------------------------------- | ----------------------- | ----------------- |
| A URL (`https://...`)                       | `[](https://...)`       | in the text part  |
| A file path (`/x.md`, `./x.md`, `~/x.pdf`)  | `[](/x.md)`             | in the text part  |
| Any other text                              | `[Some text]()`         | in the target     |
| Nothing                                     | `[]()`                  | in the target     |

When the cursor lands in the target, the editor searches the pages by title and by path,
and offers a link to a new page named after what was typed (its path is made as in §4).
Choosing one fills in the target, and the text too when it is empty. With nothing typed
yet, the pages are searched by the link text, so `[Daily TODO](` offers that page first.

Titles come from the `title:` of the front matter, else the first `#` heading, else the
file name. The same search opens after typing `](` by hand, and after a single `[` and a
few letters: `[dai` offers "Daily TODO", and choosing it writes `[Daily TODO](/daily-todo.md)`.
A `[` that is a task box (`[ ]`, `[x]`), an image (`![`) or the text of a link that already
exists does not search.

An address (`https://...`, `mailto:...`) pasted over selected text makes the text its link,
so a title and an address are not typed twice. Inside code a paste is a plain paste.

**Smart paste.** One handler decides what a paste turns into, in this order:

1. A web address pasted with nothing selected stays as it is, and the editor asks the page for
   its `<title>` (the main process, 4 seconds at most, only the start of the page is read). When
   the title comes the address becomes `[title](address)`, as one change of its own, so one undo
   brings the bare address back. If the address was edited meanwhile, or no title comes, nothing
   happens. Addresses on this computer or a private network (`localhost`, `10.x`, `192.168.x`,
   names without a dot) are never asked, and nor is an address inside a link.
2. Clipboard HTML that says more than its plain text (a link, a mark, a heading, a list, code, a
   table, a quote, a picture) is written as Markdown: `**bold**`, `*italic*`, `~~struck~~`,
   `` `code` ``, `[text](address)`, `# headings`, nested `- lists` and `1. lists` with `[ ]` boxes,
   fenced code with its language, `> quotes`, `| tables |` and `![pictures](address)`. Styles,
   classes and scripts are dropped, and words that Markdown would read as something else
   (`1.`, `- `, `*`, `[`) are escaped. HTML that is only plain words is pasted as the plain text,
   and so is anything copied from a code editor.
3. A list lands where the cursor is: pasted over an empty item it takes that item's place, and
   its lines keep the indentation and quote marks of the line they land on. A list indented with
   tabs is indented with two spaces.

A pasted file goes to the attach mod, and a paste inside code or over several selections is the
editor's plain paste.

## 12. Importing from Logseq

`tessela import-logseq GRAPH OUT` reads a Logseq graph (the folder with `pages`
and `journals`) and writes a new bundle in `OUT`. It never writes into a folder
that already has files, and it never changes the graph.

| Logseq                                | Tessela                                              |
| ------------------------------------- | ---------------------------------------------------- |
| `journals/2026_10_27.md`              | `journals/2026-10-27.md`, `type: journal`            |
| `pages/Foo Bar.md`                    | `foo-bar.md`, `type: concept`, `title: "Foo Bar"`    |
| `pages/A___B.md`, `A%2FB.md`          | `a/b.md` (a namespace is a folder)                   |
| Top-level bullet                      | A paragraph                                          |
| Nested bullets                        | A list right under that paragraph (§3)               |
| `[[Foo Bar]]`, `#[[Foo Bar]]`         | `[Foo Bar](/foo-bar.md)`                             |
| `[label]([[Foo]])`                    | `[label](/foo.md)`                                   |
| `[[Oct 27th, 2026]]`                  | `[2026-10-27](/journals/2026-10-27.md)`              |
| `[[alias]]` of a page with `alias::`  | A link to the page that declares the alias           |
| `#foo`                                | `#foo`                                               |
| Page properties (header or first bullet) | Frontmatter: `title`, `tags`, `aliases`, other keys |
| `tags:: #a #b`, `tags:: a, [[B c]]`      | `tags: ["a", "b"]`, `tags: ["a", "b-c"]`          |
| Page property `created:: [[2026-10-27]]` | `created: "2026-10-27"`, a date (§7)               |
| Block property `status:: done`        | `#status/done` on the last line of the block         |
| Block property `author:: [[Jane]]`    | `[author](/author.md): [Jane](/jane.md)`             |
| Block property `tags:: a, b`          | `#a #b`                                              |
| `((uuid))` reference, `{{embed ((uuid))}}` | The referenced block's text, inlined once       |
| `{{embed [[Page]]}}`                  | A link to the page                                   |
| `id::`, `collapsed::`, `heading::`, `logseq.*`, `:LOGBOOK:` drawers | Dropped            |
| `TODO`, `LATER`, `NOW`, `DOING`, `WAITING` | `[ ]` before the text                           |
| `DONE`; `CANCELED`                    | `[x]` before the text; `[x] ~~text~~`                |
| `[#A]` priority                       | `#priority/a`                                        |
| `SCHEDULED: <2026-10-28 Wed>`         | `SCHEDULED: 2026-10-28` (a date a range query finds) |
| `- ## Heading` bullet                 | `**Heading**` (see below)                            |
| `![x](../assets/x.png)`               | `![x](/assets/x.png)`, with `assets/` copied         |

Block properties become references, so the key itself is a concept: a page such
as `status.md` or `author.md` can describe what the property means, and
`#status/done` lives under it, so a query for `status` finds every value. A value
is written as a tag only when it is a single word; anything else, such as a URL or
a sentence, is written as `[key](/key.md): value`. Values that are already links
keep their target. Frontmatter keys that would clash with Tessela's own (`type`,
`title`, `date`, `tags`, `aliases`) are kept as `logseq-<key>`.

Block references and embeds are inlined at import time with the text the
referenced block had then. After import there is no live link between the copies.
A reference to a block that cannot be found is replaced by
`(unresolved block reference)` and counted in the report.

Headings are the one place where Logseq and Tessela differ in meaning: in Tessela a
heading scopes everything below it (§3), while a Logseq heading bullet is only
formatting. Importing it as a heading would hand its refs to every later paragraph,
so it is written as bold text instead.

Because path refs include ancestors (§3), a nested bullet still shows up under
its parent's tag after import.

Names. A page is written at the slug of its title: lowercase, words joined by `-`,
other punctuation dropped. `index` and `log` are reserved by OKF, so pages with
those names get `-page` added, and so does `home`, which Tessela reserves (§1).
Two pages with the same slug get `-2`, `-3`, and the report lists them. Links
are written with the same slugs, so they stay connected.

The importer writes only what the graph contains. It does not generate `index.md`
or `log.md`: listings are computed on demand with `tessela index` (§10), not kept
as files that go stale.

Not imported, and listed in the report: `.org` pages, whiteboards, and files that
are not valid UTF-8. Logseq macros such as `{{query ...}}` are copied as they are
and counted. Journal links are recognised in Logseq's default title format
(`Oct 27th, 2026`) and in ISO form, with or without a weekday (`2026-10-27`,
`2026-10-27 Tuesday`).
