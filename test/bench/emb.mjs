/**
 * Loads an embed.mjs dump and scores posts with the shipped rule, so model
 * candidates and learning schemes share one evaluator.
 */
import { readFile } from 'node:fs/promises'
import { TOPICS } from './topics.mjs'
import { TEMPLATE_POOL, NEGATIVE_POOL } from './probes.mjs'

const DIR = new URL('./corpus/emb/', import.meta.url)
const T = TEMPLATE_POOL.length

export async function load(slug) {
  const meta = JSON.parse(await readFile(new URL(`${slug}.json`, DIR), 'utf8'))
  const vec = async (name) => { const b = await readFile(new URL(`${slug}.${name}.bin`, DIR)); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4) }
  const probes = await vec('probes')
  const platforms = {}
  for (const [p, m] of Object.entries(meta.platforms)) platforms[p] = { n: m.n, topics: m.topics, X: await vec(p) }
  return { meta, dim: meta.dim, probes, platforms }
}

export const dot = (a, ai, b, bi, d) => { let s = 0; for (let k = 0; k < d; k++) s += a[ai + k] * b[bi + k]; return s }

export function normalize(v) { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return v.map((x) => x / s) }

/** Unit prototype per topic: mean of its template vectors. */
export function prototypes(E, templates = [...Array(T).keys()]) {
  const d = E.dim
  return TOPICS.map((_, i) => {
    const v = new Float32Array(d)
    for (const j of templates) for (let k = 0; k < d; k++) v[k] += E.probes[(i * T + j) * d + k]
    return normalize(v)
  })
}

export function negativeMean(E) {
  const d = E.dim, n0 = TOPICS.length * T
  const v = new Float32Array(d)
  for (let j = 0; j < NEGATIVE_POOL.length; j++) for (let k = 0; k < d; k++) v[k] += E.probes[(n0 + j) * d + k] / NEGATIVE_POOL.length
  return v
}

/** margin[topic][row] for one platform; the mean of cosines to the negatives is
 *  the cosine to their (unnormalised) mean, so it costs one dot. */
export function margins(E, platform, protos, neg = negativeMean(E)) {
  const { X, n } = E.platforms[platform], d = E.dim
  const out = protos.map(() => new Float32Array(n))
  for (let r = 0; r < n; r++) {
    const nm = dot(X, r * d, neg, 0, d)
    protos.forEach((p, i) => { out[i][r] = dot(X, r * d, p, 0, d) - nm })
  }
  return out
}

export function auc(scores, labels) {
  const idx = [...scores.keys()].sort((a, b) => scores[a] - scores[b])
  let pos = 0, neg = 0, rank = 0
  idx.forEach((j, r) => { if (labels[j]) { pos++; rank += r + 1 } else neg++ })
  return pos && neg ? (rank - pos * (pos + 1) / 2) / (pos * neg) : NaN
}

export function prf(pairs, thr) {
  let tp = 0, fp = 0, fn = 0
  for (const [s, y] of pairs) { if (s >= thr) y ? tp++ : fp++; else if (y) fn++ }
  const p = tp + fp ? tp / (tp + fp) : 0, r = tp + fn ? tp / (tp + fn) : 0
  return { p, r, f1: p + r ? 2 * p * r / (p + r) : 0 }
}

export const GRID = Array.from({ length: 161 }, (_, i) => -0.04 + i * 0.001)
