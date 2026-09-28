/**
 * Rebuilds margins from the probe pass. A mean-pooled prototype over a subset
 * of the probes is
 *
 *   cos(post, proto) = sum_j cos(post, v_j) / ||sum_j v_j||
 *
 * with the denominator read off the probe Gram matrix, so any template set,
 * negative bank or negative aggregation can be scored without the model.
 */
import { readFile } from 'node:fs/promises'
import { TOPICS } from './topics.mjs'
import { TEMPLATE_POOL, NEGATIVE_POOL, SHIPPED } from './probes.mjs'

const DIR = new URL('./corpus/', import.meta.url)
export const data = JSON.parse(await readFile(new URL('probes.json', DIR), 'utf8'))
const T = TEMPLATE_POOL.length
const NEG0 = TOPICS.length * T
const gram = data.gram

/** ||sum of the chosen template vectors||, from the Gram matrix. */
function norm(idx) {
  let s = 0
  for (const a of idx) for (const b of idx) s += gram[a][b]
  return Math.sqrt(s)
}

const range = (n) => [...Array(n).keys()]

export const NEG_BANKS = {
  shipped: SHIPPED.negatives,
  all: range(NEGATIVE_POOL.length),
  // The shipped eight plus the two shapes they miss: a headline and a comment.
  headline: [...SHIPPED.negatives, 8, 9],
  comment: [...SHIPPED.negatives, 11, 12, 13, 14],
  both: [...SHIPPED.negatives, 8, 9, 11, 12, 13, 14],
  wide: [...SHIPPED.negatives, 8, 9, 10, 11, 12, 13, 14, 15, 22, 23, 24, 27],
  generic: [0, 8, 9, 13, 15, 22, 27, 29, 30]
}

export const TEMPLATE_SETS = {
  shipped: SHIPPED.templates,
  bare: [0],
  pool: range(TEMPLATE_POOL.length),
  // Adds the two shapes the corpus actually contains beyond a status update.
  plus: [...SHIPPED.templates, 6, 7],
  terse: [0, 1, 5]
}

/** How the negative bank collapses to one number per post. `max` is what ships. */
export const AGGS = {
  max: (v) => Math.max(...v),
  mean: (v) => v.reduce((a, b) => a + b, 0) / v.length,
  top3: (v) => { const s = [...v].sort((a, b) => b - a).slice(0, 3); return s.reduce((a, b) => a + b, 0) / s.length },
  // Halfway between the two: the peak, pulled toward the bulk.
  mid: (v) => 0.5 * Math.max(...v) + 0.5 * (v.reduce((a, b) => a + b, 0) / v.length)
}

/** Per (platform, topic) margins, as [margin, isPositive] pairs, split into the
 *  half a sweep is allowed to choose on and the half it is judged on. With this
 *  many configurations, picking on everything would fit the corpus. */
export function build(cfg) {
  const tIdx = TEMPLATE_SETS[cfg.templates]
  const nIdx = NEG_BANKS[cfg.negatives]
  const agg = AGGS[cfg.agg]
  const denom = TOPICS.map((_, i) => norm(tIdx.map((j) => i * T + j)))
  const out = {}
  for (const [platform, rows] of Object.entries(data.platforms)) {
    const halves = { fit: TOPICS.map(() => []), hold: TOPICS.map(() => []) }
    rows.forEach((r, n) => {
      const per = halves[n % 2 ? 'hold' : 'fit']
      const neg = agg(nIdx.map((k) => r.sims[NEG0 + k]))
      const has = new Set(r.topics)
      TOPICS.forEach((t, i) => {
        let s = 0
        for (const j of tIdx) s += r.sims[i * T + j]
        per[i].push([s / denom[i] - neg, has.has(t.id) ? 1 : 0])
      })
    })
    out[platform] = halves
  }
  return out
}

/** Rank-based, ties averaged. */
export function auc(pairs) {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0])
  let i = 0
  let rankSum = 0
  let pos = 0
  while (i < sorted.length) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1][0] === sorted[i][0]) j++
    const avg = (i + j) / 2 + 1
    for (let k = i; k <= j; k++) if (sorted[k][1]) { rankSum += avg; pos++ }
    i = j + 1
  }
  const neg = sorted.length - pos
  if (!pos || !neg) return NaN
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg)
}

export function prf(pairs, thr) {
  let tp = 0, fp = 0, fn = 0
  for (const [m, y] of pairs) {
    if (m >= thr) { if (y) tp++; else fp++ } else if (y) fn++
  }
  if (!tp) return { f1: 0, p: 0, r: 0 }
  const p = tp / (tp + fp)
  const r = tp / (tp + fn)
  return { f1: (2 * p * r) / (p + r), p, r }
}

export const GRID = range(121).map((i) => -0.02 + i * 0.001)
