import type { Adapter } from '../../adapters/types.js'
import type { Presenter } from './types.js'
import { generic } from './generic.js'
import { blueskyPresenter } from './bluesky.js'
import { mastodonPresenter } from './mastodon.js'
import { twitterPresenter } from './twitter.js'
import { redditPresenter } from './reddit.js'
import { youtubePresenter } from './youtube.js'
import { hackernewsPresenter } from './hackernews.js'

const NATIVE: Record<string, Presenter> = {
  bluesky: blueskyPresenter,
  mastodon: mastodonPresenter,
  twitter: twitterPresenter,
  reddit: redditPresenter,
  youtube: youtubePresenter,
  hackernews: hackernewsPresenter
}

export function presenterFor(adapter: Adapter): Presenter {
  return NATIVE[adapter.id] ?? generic(adapter)
}

export type { Presenter, Hidden, Action } from './types.js'
