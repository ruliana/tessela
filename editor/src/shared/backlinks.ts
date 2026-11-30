// The order of the backlinks panel (spec §5). A link from a home page says "this page matters",
// so those mentions come first, the most specific folder's home first. After them, the most
// recently changed page comes first. Pages changed at the same time, or at an unknown time, keep their order.

import type { Hit, QueryArgs } from "./api";
import { isJournalPath, pageId } from "./pages";

/**
 * The queries that find what mentions the page at `path`. A mention is the block that holds the link, or the
 * heading that holds it, never the blocks that only sit under that block or heading, so `own`: without it a
 * link in a heading lists the whole section, and in a page's title the whole page. A journal day is also what
 * blocks on other pages date themselves to.
 */
export function backlinkQueries(path: string): QueryArgs[] {
  const id = pageId(path).toLowerCase();
  const queries: QueryArgs[] = [{ refs: [id], own: true, limit: 300 }];
  if (isJournalPath(path)) {
    const day = id.replace("journals/", "");
    queries.push({ from: day, to: day, limit: 300 });
  }
  return queries;
}

/** Whether `path` is a folder's `home.md`. */
export function isHomePath(path: string): boolean {
  return path === "home.md" || path.endsWith("/home.md");
}

/** Whether a hit sits on a home page. Older `tessela` builds do not say, so the path decides. */
export function isHomeHit(hit: Hit): boolean {
  return hit.home ?? isHomePath(hit.path);
}

/** Home hits first, deepest folder first; then newest file first; ties in their order. */
export function orderBacklinks(hits: Hit[]): Hit[] {
  const depth = (hit: Hit) => hit.path.split("/").length - 1;
  const rank = (hit: Hit) => (isHomeHit(hit) ? -(depth(hit) + 1) : 1);
  return hits
    .map((hit, i) => ({ hit, i }))
    .sort((a, b) => rank(a.hit) - rank(b.hit) || (b.hit.modified ?? -1) - (a.hit.modified ?? -1) || a.i - b.i)
    .map(({ hit }) => hit);
}
