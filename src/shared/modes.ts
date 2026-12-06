import type { Action, Category, ModeId, ModeState, Settings } from './types.js'
import { topicName } from '../engine/prompts.js'

/**
 * Feed modes: a lens the reader puts over one site at a time, on top of their
 * own filters. A mode is a few categories CleanScroll writes for the reader, and at
 * most a change to how their own filters hide. Nothing about a mode is stored
 * beyond which one is on, so improving a mode's wording improves it for
 * everyone already using it.
 *
 * A mode's categories go to the engine like any other, under ids no reader's
 * category can have (`mode:<id>:<n>`), so corrections and counts work on them
 * unchanged. They are sent while the mode is on for any site; a page ignores
 * verdicts from modes that are not on for it.
 */
export interface Mode {
  id: ModeId
  label: string
  /** One line for the control that picks it. */
  blurb: string
  /** The categories the mode adds on a site. */
  categories(settings: Settings): Category[]
  /** How the reader's own filters hide while the mode is on, if not as set. */
  action?: Action
}

/** Spoiler Shield's wording when the reader has not written their own. */
export const SPOILERS = 'spoilers for TV shows, films, games and sports results'

/** An hour: long enough to read something through, short enough that the
 *  reader does not come back to an unfiltered feed days later. */
export const PAUSE_MS = 60 * 60 * 1000

const made = (mode: ModeId, n: number, text: string, action: Action, extra: Partial<Category> = {}): Category =>
  ({ id: `mode:${mode}:${n}`, text, enabled: true, sensitivity: 50, action, ...extra })

export const MODES: readonly Mode[] = [
  {
    id: 'default',
    label: 'Default',
    blurb: 'Your filters, as you set them.',
    categories: () => []
  },
  {
    id: 'focus',
    label: 'Focus',
    blurb: 'Ads, reposts and engagement bait go, and your filters remove posts instead of folding them.',
    action: 'vanish',
    // Rules, not topics: what a site marks as an ad or a repost is certain,
    // and costs no model time.
    categories: () => [
      made('focus', 0, 'is:ad', 'vanish', { label: 'Ads' }),
      made('focus', 1, 'is:repost', 'vanish', { label: 'Reposts' }),
      made('focus', 2, 'is:bait', 'vanish', { label: 'Engagement bait' })
    ]
  },
  {
    id: 'calm',
    label: 'Calm',
    blurb: 'Outrage, breaking news and disasters are removed. Your filters stay as set.',
    categories: () => [
      made('calm', 0, 'rage bait, outrage, heated arguments', 'vanish', { label: 'Outrage' }),
      made('calm', 1, 'breaking news, politics, elections', 'vanish', { label: 'News and politics' }),
      made('calm', 2, 'war, violence, disasters, crime', 'vanish', { label: 'Distressing news' })
    ]
  },
  {
    id: 'spoilers',
    label: 'Spoilers',
    blurb: 'Posts that could spoil a show, film, game or match are blurred until you choose to look.',
    categories: (s) => [made('spoilers', 0, s.spoilers.trim() || SPOILERS, 'blur', { sensitivity: 60, label: 'Possible spoiler' })]
  },
  {
    id: 'pause',
    label: 'Pause',
    blurb: 'Nothing is filtered on this site for an hour.',
    categories: () => []
  }
]

export function modeById(id: ModeId): Mode {
  return MODES.find((m) => m.id === id) ?? MODES[0]!
}

/** The mode on a site now. A pause that has run out is the default again. */
export function modeOn(settings: Settings, siteId: string, now = Date.now()): Mode {
  const state: ModeState | undefined = settings.modes?.[siteId]
  if (!state) return MODES[0]!
  if (state.id === 'pause' && (state.until ?? 0) <= now) return MODES[0]!
  return modeById(state.id)
}

/** Whether a category id is one a mode wrote. */
export const isModeCategory = (id: string): boolean => id.startsWith('mode:')

/** The reader's categories that filter, untouched. */
export function ownCategories(settings: Settings): Category[] {
  return settings.categories.filter((c) => c.enabled && c.text.trim())
}

/** What filters a page on one site: the reader's categories, hiding as the
 *  mode says, and the mode's own. Empty while the site is paused. */
export function categoriesOn(settings: Settings, siteId: string, now = Date.now()): Category[] {
  const mode = modeOn(settings, siteId, now)
  if (mode.id === 'pause') return []
  const own = ownCategories(settings).map((c) => (mode.action ? { ...c, action: mode.action } : c))
  return [...own, ...mode.categories(settings)]
}

/** What the engine is told: the reader's categories, and those of every mode
 *  on for some site. Each mode once, however many sites use it. */
export function engineCategories(settings: Settings, now = Date.now()): Category[] {
  const modes = new Set(Object.keys(settings.modes ?? {}).map((site) => modeOn(settings, site, now)))
  return [...ownCategories(settings), ...[...modes].flatMap((m) => m.categories(settings))]
}

/** What a page calls a category: a mode's label, or the topic's first part. */
export function labelOf(category: Category): string {
  return category.label ?? topicName(category.text)
}
