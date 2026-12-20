import type { Category, Post, ClassifyResult, EngineSettings, Feedback, Settings, Stats } from './types.js'

export type ToBackground =
  | { kind: 'classify'; posts: Post[]; platform?: string }
  | { kind: 'getSettings' }
  | { kind: 'setSettings'; settings: Settings }
  | { kind: 'engineStatus' }
  /** A page with something to filter is loading: load the engine now, so it
   *  is ready by the time the page's posts are. */
  | { kind: 'warm' }
  | { kind: 'count'; counts: Stats }
  | { kind: 'getStats' }
  | { kind: 'resetStats' }
  /** `neg`: hidden but not about the topic. `pos`: shown but should not be. */
  | { kind: 'correct'; categoryId: string; text: string; as: 'pos' | 'neg' }
  | { kind: 'getFeedback' }
  | { kind: 'forget'; categoryId: string }
  /** The language-model engine's API key. Kept out of Settings, which every
   *  tab receives. Empty clears it. */
  | { kind: 'setKey'; key: string }
  | { kind: 'hasKey' }
  /** Load the engine, or send a language model one test post. */
  | { kind: 'checkEngine' }
  /** What a category the reader is still writing would hide among these
   *  posts. Answered with `classified`. */
  | { kind: 'preview'; posts: Post[]; category: Category; platform?: string }
  /** A page's own SaneScroll control has no way to open the options page itself. */
  | { kind: 'openOptions' }

export type ToOffscreen =
  | { kind: 'setCategories'; categories: Category[]; feedback?: Feedback; engine: EngineSettings; apiKey?: string }
  | { kind: 'classify'; posts: Post[]; platform?: string }
  | { kind: 'status' }
  | { kind: 'check' }
  | { kind: 'preview'; posts: Post[]; category: Category; platform?: string }

/** What the engine reports about itself. `remote` is true when posts leave
 *  this machine; `usage` counts what a language-model engine has sent. */
export interface EngineStatus {
  state: EngineState
  detail: string
  backend: EngineSettings['backend']
  remote: boolean
  usage?: { requests: number; posts: number; cost: number }
}

export type FromBackground =
  | { kind: 'classified'; results: ClassifyResult[] }
  | { kind: 'settings'; settings: Settings }
  | ({ kind: 'status' } & EngineStatus)
  | { kind: 'key'; present: boolean }
  | { kind: 'checked'; ok: boolean; detail: string; ms: number }
  | { kind: 'stats'; stats: Stats }
  | { kind: 'feedback'; feedback: Feedback }
  /** Corrections changed the scores: cached verdicts are stale. */
  | { kind: 'rescore' }
  /** The reader picked "Hide posts like this" on the post they right-clicked. */
  | { kind: 'hideLike'; categoryId: string; selection?: string }

export type EngineState = 'idle' | 'loading' | 'ready' | 'error'

/** What the popup asks the page it was opened on. */
export type ToPage =
  /** Which site the page was recognised as. */
  | { kind: 'which' }
  /** The reader turned SaneScroll off for this host: put the page back as it was. */
  | { kind: 'off' }

/** The answer to `which`: none when the page is not one SaneScroll reads. */
export type PageSite = { kind: 'site'; id: string; label: string } | { kind: 'none' }
