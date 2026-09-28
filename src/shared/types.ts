/** A category the user typed, plus everything derived from it. */
export interface Category {
  id: string
  /** Exactly what the user typed. Never rewritten in place — shown back verbatim. */
  text: string
  enabled: boolean
  /** 0-100. Higher hides more. Maps to a threshold via a calibrated curve. */
  sensitivity: number
  action: 'collapse' | 'blur'
}

export interface Settings {
  categories: Category[]
  /** Per-platform kill switch, keyed by adapter id. */
  platforms: Record<string, boolean>
  /** Hide posts until judged. Off trades a flash of unfiltered content for speed. */
  hideFirst: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  categories: [],
  platforms: {},
  hideFirst: true
}

/** How often each category hid a post, and how often the reader overrode it.
 *  A category with more overrides than hides is set too strict -- which is the
 *  one thing a sensitivity slider cannot tell the user by itself. */
export type Stats = Record<string, { hidden: number; shown: number }>

/** What the content script sends per post. */
export interface ClassifyRequest {
  /** Stable across DOM recycling in virtualised feeds. */
  key: string
  text: string
}

export interface CategoryVerdict {
  categoryId: string
  score: number
  /** Whether `score` cleared this category's calibrated threshold. */
  matched: boolean
}

export interface ClassifyResult {
  key: string
  verdicts: CategoryVerdict[]
}
