import type { Adapter } from './types.js'
import { bluesky } from './bluesky.js'
import { mastodon } from './mastodon.js'
import { hackernews } from './hackernews.js'
import { twitter } from './twitter.js'
import { reddit } from './reddit.js'
import { youtube } from './youtube.js'

export const ADAPTERS: Adapter[] = [bluesky, mastodon, hackernews, twitter, reddit, youtube]

export function adapterFor(url: URL): Adapter | null {
  return ADAPTERS.find((a) => a.matches(url)) ?? null
}

export type { Adapter }
