// Acceptance tests: every feature of the editor (spec §11) driven in a real window.
// Run with `npm run e2e:acceptance` (needs a display: `xvfb-run -a npm run e2e:acceptance`).
// ONLY=regex runs the tests whose "suite name" matches, e.g. ONLY="Tab and" or ONLY=Undo.

import { runAll } from "./harness.mjs";
import "./acceptance/journals.mjs";
import "./acceptance/navigation.mjs";
import "./acceptance/search.mjs";
import "./acceptance/blocks.mjs";
import "./acceptance/selectmode.mjs";
import "./acceptance/format.mjs";
import "./acceptance/smartpaste.mjs";
import "./acceptance/menus.mjs";
import "./acceptance/syntax.mjs";
import "./acceptance/preview.mjs";
import "./acceptance/reveal.mjs";
import "./acceptance/files.mjs";
import "./acceptance/look.mjs";
import "./acceptance/properties.mjs";
import "./acceptance/strip.mjs";
import "./acceptance/tiles.mjs";
import "./acceptance/palette.mjs";
import "./acceptance/motion.mjs";
import "./acceptance/dates.mjs";
import "./acceptance/home.mjs";
import "./acceptance/links.mjs";
import "./acceptance/mods.mjs";
import "./acceptance/skillmods.mjs";
import "./acceptance/modspanel.mjs";
import "./acceptance/pages.mjs";
import "./acceptance/peek.mjs";
import "./acceptance/attach.mjs";
import "./acceptance/folding.mjs";
import "./acceptance/agenda.mjs";
import "./acceptance/livelists.mjs";
import "./acceptance/unlinked.mjs";
import "./acceptance/related.mjs";
import "./acceptance/changes.mjs";
import "./acceptance/folders.mjs";
import "./acceptance/searchmod.mjs";
import "./acceptance/outline.mjs";
import "./acceptance/stickypath.mjs";
import "./acceptance/lists.mjs";
import "./acceptance/propertiesmod.mjs";
import "./acceptance/newpage.mjs";
import "./acceptance/gfm.mjs";
import "./acceptance/favorites.mjs";
import "./acceptance/drawers.mjs";
import "./acceptance/surface.mjs";
import "./acceptance/updates.mjs";
import "./acceptance/writing.mjs";
import "./acceptance/whichkey.mjs";

await runAll();
