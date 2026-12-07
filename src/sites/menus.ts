import type { NativeMenu } from './types.js'
import { menu as twitter } from './twitter/presenter.js'
import { menu as bluesky } from './bluesky/presenter.js'
import { menu as mastodon } from './mastodon/presenter.js'
import { menu as reddit } from './reddit/presenter.js'
import { menu as youtube } from './youtube/presenter.js'

/** Sites whose posts carry their own menu, by site id. SaneScroll's item goes
 *  in it and the hover button stays away. */
export const MENUS: Readonly<Record<string, NativeMenu>> = { twitter, bluesky, mastodon, reddit, youtube }
