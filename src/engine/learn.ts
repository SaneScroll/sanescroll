import { cosine } from './vector.js'

/**
 * Corrections nudge a post's margin toward or away from the category by how
 * close it sits to the nearest post the reader already judged. Moving the
 * threshold instead makes F1 fall, and a Rocchio prototype shift collapses
 * after one correction (test/bench/learn.mjs). TAU refitted with
 * test/bench/corrections.mjs: F1 at s=50 goes 0.747, 0.778 after five, 0.798
 * after twenty, matching or beating the old 0.85 at every slider stop. Lower TAU
 * or higher BETA lets one correction swing too many posts, and F1 drops.
 */
export const BETA = 0.1
export const TAU = 0.8

/** A repost or near-copy of a judged post gets the same verdict outright. */
export const SAME = 0.97

/** Enough to cover a reader's corrections; the oldest drop off first. */
export const KEEP = 50

export interface Examples {
  pos: Float32Array[]
  neg: Float32Array[]
}

const nearest = (post: Float32Array, rows: Float32Array[]): number =>
  rows.reduce((m, e) => Math.max(m, cosine(post, e)), -1)

const pull = (c: number): number => Math.max(0, c - TAU) / (1 - TAU)

export interface Adjusted {
  margin: number
  /** Set when the post is a near-copy of a judged one: the reader's call stands. */
  verdict?: boolean
}

export function adjust(post: Float32Array, margin: number, ex: Examples | undefined): Adjusted {
  if (!ex || (!ex.pos.length && !ex.neg.length)) return { margin }
  const p = ex.pos.length ? nearest(post, ex.pos) : -1
  const n = ex.neg.length ? nearest(post, ex.neg) : -1
  if (n >= SAME && n >= p) return { margin: margin - BETA * pull(n), verdict: false }
  if (p >= SAME) return { margin: margin + BETA * pull(p), verdict: true }
  return { margin: margin + BETA * pull(p) - BETA * pull(n) }
}
