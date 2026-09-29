import type { ClassifyRequest, ClassifyResult, Feedback, Settings, Stats } from './types.js'

export type ToBackground =
  | { kind: 'classify'; posts: ClassifyRequest[]; platform?: string }
  | { kind: 'getSettings' }
  | { kind: 'setSettings'; settings: Settings }
  | { kind: 'engineStatus' }
  | { kind: 'count'; counts: Stats }
  | { kind: 'getStats' }
  | { kind: 'resetStats' }
  /** `neg`: hidden but not about the topic. `pos`: shown but should not be. */
  | { kind: 'correct'; categoryId: string; text: string; as: 'pos' | 'neg' }
  | { kind: 'getFeedback' }
  | { kind: 'forget'; categoryId: string }

export type ToOffscreen =
  | { kind: 'init'; categories: { id: string; text: string }[] }
  | { kind: 'classify'; posts: ClassifyRequest[]; platform?: string }

export type FromBackground =
  | { kind: 'classified'; results: ClassifyResult[] }
  | { kind: 'settings'; settings: Settings }
  | { kind: 'status'; state: EngineState; detail?: string }
  | { kind: 'stats'; stats: Stats }
  | { kind: 'feedback'; feedback: Feedback }
  /** Corrections changed the scores: cached verdicts are stale. */
  | { kind: 'rescore' }
  /** The reader picked "Hide posts like this" on the post they right-clicked. */
  | { kind: 'hideLike'; categoryId: string; selection?: string }

export type EngineState = 'idle' | 'loading' | 'ready' | 'error'
