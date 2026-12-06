/**
 * Every site CleanScroll runs on. Adding one is a folder under `src/sites/` and a
 * line here; the manifest, the popup, the options page and the test suites
 * all read this list. See `src/sites/README.md`.
 *
 * Order matters only on hosts the reader turned CleanScroll on for, where the first
 * site whose `detect` accepts the page takes it: `generic` accepts any page,
 * so it stays last.
 */
import type { Site, Display } from './types.js'
import { matchesPattern } from './kit/match.js'
import { strip } from './kit/strip.js'
import { display } from './kit/display.js'
import { bluesky } from './bluesky/index.js'
import { generic } from './generic/index.js'
import { hackernews } from './hackernews/index.js'
import { lobsters } from './lobsters/index.js'
import { mastodon } from './mastodon/index.js'
import { reddit } from './reddit/index.js'
import { twitter } from './twitter/index.js'
import { youtube } from './youtube/index.js'

export const SITES: readonly Site[] = [bluesky, mastodon, hackernews, lobsters, twitter, reddit, youtube, generic]

export function matches(site: Site, url: URL): boolean {
  return site.matches ? site.matches(url) : site.hosts.some((p) => matchesPattern(p, url))
}

/** The site for a page. A listed host decides by URL alone; elsewhere, given
 *  the parsed page, the first site that recognises it. Only pass `doc` on a
 *  host the reader turned CleanScroll on for: `generic` accepts any page. */
export function siteFor(url: URL, doc?: Document): Site | null {
  return SITES.find((s) => matches(s, url)) ?? (doc && SITES.find((s) => s.detect?.(doc))) ?? null
}

/** The sites CleanScroll runs on without being asked, for the popup and the options
 *  page to name. */
export function listed(): Site[] {
  return SITES.filter((s) => s.hosts.length > 0)
}

/** How the content script draws a hidden post on this site: the site's own
 *  presenter, or the kit's strip, for collapse and blur; the kit for dim and
 *  vanish. */
export function displayFor(site: Site): Display {
  return display(site, site.present?.(site) ?? strip(site))
}

export type { Site, Presenter, Display, Hidden, Shown, Handlers, Action, Drawn } from './types.js'
