/** How a hidden post is drawn.
 *  collapse  the site's own tombstone, or a one-line strip
 *  blur      a veil over the post, keeping its height
 *  dim       faded in place; pointing at it brings it back
 *  vanish    removed, counted only in CleanScroll's own control: for filters that
 *            would otherwise leave a column of tombstones */
export type Action = 'collapse' | 'blur' | 'dim' | 'vanish'

export const ACTIONS: readonly { id: Action; label: string }[] = [
  { id: 'collapse', label: 'Collapse' },
  { id: 'blur', label: 'Blur' },
  { id: 'dim', label: 'Dim' },
  { id: 'vanish', label: 'Remove' }
]

/** A category the user typed, plus everything derived from it. */
export interface Category {
  id: string
  /** Exactly what the user typed. Never rewritten in place — shown back verbatim. */
  text: string
  enabled: boolean
  /** 0-100. Higher hides more. Maps to a threshold via a calibrated curve. */
  sensitivity: number
  action: Action
  /** What the page calls it, when the text is a rule rather than words
   *  (`is:ad`). Set only on the categories a feed mode brings. */
  label?: string
}

/** A lens over one site's feed. See src/shared/modes.ts. */
export type ModeId = 'default' | 'focus' | 'calm' | 'spoilers' | 'pause'

export interface ModeState {
  id: ModeId
  /** When a pause ends, in ms since the epoch. */
  until?: number
}

/** Which engine judges posts. `local` is the bundled embedder and never
 *  touches the network. `llm` is any OpenAI-compatible chat endpoint: a
 *  server on this machine (Ollama, LM Studio, llama.cpp) or a hosted one the
 *  reader has a key for (OpenRouter). Its key is stored apart from Settings,
 *  which are broadcast to every tab. */
export interface EngineSettings {
  backend: 'local' | 'llm'
  llm: { baseUrl: string; model: string }
}

export interface Settings {
  categories: Category[]
  /** Per-platform kill switch, keyed by adapter id. */
  platforms: Record<string, boolean>
  /** Hide posts until judged. Off trades a flash of unfiltered content for speed. */
  hideFirst: boolean
  engine: EngineSettings
  /** The feed mode on each site, keyed by site id. Absent means default. */
  modes: Record<string, ModeState>
  /** What Spoiler Shield hides, in the reader's words. Empty means the
   *  shield's own wording. */
  spoilers: string
}

export const DEFAULT_SETTINGS: Settings = {
  categories: [],
  platforms: {},
  hideFirst: true,
  engine: { backend: 'local', llm: { baseUrl: 'https://openrouter.ai/api/v1', model: '' } },
  modes: {},
  spoilers: ''
}

/** How often each category hid a post, and how often the reader overrode it.
 *  A category with more overrides than hides is set too strict -- which is the
 *  one thing a sensitivity slider cannot tell the user by itself. */
export type Stats = Record<string, { hidden: number; shown: number }>

/** Posts the reader corrected, per category id. Kept as text, not vectors, so
 *  a model change re-embeds them instead of comparing across spaces. `topic`
 *  is the text they were judged against; retyping the category drops them. */
export type Feedback = Record<string, { topic: string; pos: string[]; neg: string[] }>

/** What the content script sends per post. Only `key` and `text` are
 *  required; a site that reads more of the post fills the rest in, and the
 *  structural rules and the language-model engine use it. */
export interface Post {
  /** Stable across DOM recycling in virtualised feeds. */
  key: string
  /** The body: what the post says. */
  text: string
  /** Headline, video or story title. */
  title?: string
  /** A quoted post or crosspost shown inside this one. */
  quotedText?: string
  /** An embedded link card: its title and the domain it points at. */
  linkTitle?: string
  linkDomain?: string
  /** Display name, and the handle without its @ (or u/, or channel id). */
  author?: string
  handle?: string
  /** Subreddit, community, list or group, without its r/ prefix. */
  community?: string
  flair?: string
  mediaAlt?: string[]
  /** The site's own ad or sponsored marker. */
  isPromoted?: boolean
  isRepost?: boolean
  kind?: 'post' | 'comment' | 'video' | 'short'
}

/** Everything about a post beyond its identity and body: what a site's
 *  `extract` reads off the page. */
export type PostFields = Omit<Post, 'key' | 'text'>

export interface CategoryVerdict {
  categoryId: string
  score: number
  /** Whether `score` cleared this category's calibrated threshold. */
  matched: boolean
  /** Which tier decided: a structural rule, the local model, or a language
   *  model (on this machine or remote). */
  by?: 'rule' | 'local' | 'llm'
}

export interface ClassifyResult {
  key: string
  verdicts: CategoryVerdict[]
}
