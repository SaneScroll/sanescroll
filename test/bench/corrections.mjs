/**
 * The shipped learner on the 63-topic bench: F1 on held-out posts after k
 * corrections, by kind. Half of each topic's judged posts is the stream the
 * simulated reader corrects (only visible mistakes), the other half is scored.
 *
 *   node test/bench/corrections.mjs          S=25 TAU=0.75 KS=0,3,10 to vary
 */
import { readFile } from 'node:fs/promises'
import { loadDump, queryVectors, margin } from './qeval.mjs'
import { QUERIES, KINDS } from './queries.mjs'
import { PLATFORM_OFFSETS, thresholdFor, MARGIN_KNOTS } from '../../src/engine/calibrate.ts'
import { topicParts, isName, mentions } from '../../src/engine/prompts.ts'
// learn.ts imports vector.js, which node cannot resolve from the .ts source.
const L = { BETA: 0.1, TAU: 0.8, SAME: 0.97 }
const slug = 'Xenova__gte-small.q8'
const qrels = JSON.parse(await readFile('test/bench/corpus/qrels/qrels.json', 'utf8'))
const E = await loadDump(slug), Q = await queryVectors(E, slug)
const T = {}; for (const p of Object.keys(E.platforms)) T[p] = JSON.parse(await readFile(`test/bench/corpus/${p}.json`, 'utf8'))
const site = (p, i) => T[p][i].platform ?? T[p][i].source ?? p
const vec = (p, i) => E.platforms[p].X.subarray(i * E.dim, (i + 1) * E.dim)
const f1 = (P) => { let tp = 0, fp = 0, fn = 0; for (const [m, y] of P) { if (m) y ? tp++ : fp++; else if (y) fn++ } return tp ? 2 * tp / (2 * tp + fp + fn) : 0 }
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 } }
const KS = (process.env.KS ?? '0,1,3,5,10').split(',').map(Number), SEEDS = 10
const beta = +(process.env.BETA ?? L.BETA), tau = +(process.env.TAU ?? L.TAU)
const pull = c => Math.max(0, c - tau) / (1 - tau)
const cos = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s }
function adjust(v, m, ex) {
  if (!ex.pos.length && !ex.neg.length) return { margin: m }
  const p = ex.pos.reduce((x, e) => Math.max(x, cos(v, e)), -1), n = ex.neg.reduce((x, e) => Math.max(x, cos(v, e)), -1)
  if (n >= L.SAME && n >= p) return { margin: m - beta * pull(n), verdict: false }
  if (p >= L.SAME) return { margin: m + beta * pull(p), verdict: true }
  return { margin: m + beta * pull(p) - beta * pull(n) }
}
const res = {}
for (const [qi, q] of QUERIES.entries()) {
  const j = qrels[q.id]; if (!j) continue
  const J = Object.entries(j).filter(([, l]) => l !== .5); if (J.filter(([, l]) => l === 1).length < 5) continue
  const name = isName(q.text), t = thresholdFor(+(process.env.S ?? 50), undefined, MARGIN_KNOTS, topicParts(q.text).length, name)
  const R = J.map(([k, l]) => { const [p, i] = k.split(':'); return { v: vec(p, +i), m: margin(E, Q, qi, p, +i) - (PLATFORM_OFFSETS[site(p, +i)] ?? 0), lex: name && mentions(q.text, T[p][+i].text), y: l === 1 ? 1 : 0 } })
  for (let seed = 0; seed < SEEDS; seed++) {
    const r = rng(seed * 97 + qi); const idx = R.map((_, i) => i).sort(() => r() - .5)
    const stream = idx.filter((_, i) => i % 2 === 0).map(i => R[i]), test = idx.filter((_, i) => i % 2).map(i => R[i])
    for (const k of KS) {
      const ex = { pos: [], neg: [] }
      for (const x of stream) { if (ex.pos.length + ex.neg.length >= k) break
        const a = adjust(x.v, x.m, ex), hid = a.verdict ?? (x.lex || a.margin >= t)
        if (hid && !x.y) ex.neg.push(x.v); else if (!hid && x.y) ex.pos.push(x.v) }
      const f = f1(test.map(x => { const a = adjust(x.v, x.m, ex); return [a.verdict ?? (x.lex || a.margin >= t), x.y] }))
      ;((res[q.kind] ??= {})[k] ??= []).push(f); ((res.ALL ??= {})[k] ??= []).push(f)
    }
  }
}
const avg = a => (a.reduce((s, x) => s + x, 0) / a.length).toFixed(3)
console.log(`beta ${beta} tau ${tau}`); for (const k of [...KINDS, 'ALL']) console.log(k.padEnd(11), KS.map(n => `k${n} ${avg(res[k][n])}`).join('  '))
