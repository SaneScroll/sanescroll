import type { ClassifyRequest, ClassifyResult, Settings, Stats } from './types.js'

export type ToBackground =
  | { kind: 'classify'; posts: ClassifyRequest[]; platform?: string }
  | { kind: 'getSettings' }
  | { kind: 'setSettings'; settings: Settings }
  | { kind: 'engineStatus' }
  | { kind: 'count'; counts: Stats }
  | { kind: 'getStats' }
  | { kind: 'resetStats' }

export type ToOffscreen =
  | { kind: 'init'; categories: { id: string; text: string }[] }
  | { kind: 'classify'; posts: ClassifyRequest[]; platform?: string }

export type FromBackground =
  | { kind: 'classified'; results: ClassifyResult[] }
  | { kind: 'settings'; settings: Settings }
  | { kind: 'status'; state: EngineState; detail?: string }
  | { kind: 'stats'; stats: Stats }

export type EngineState = 'idle' | 'loading' | 'ready' | 'error'
