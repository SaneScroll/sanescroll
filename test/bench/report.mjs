/**
 * Turns corpus/scores.json into the numbers that decide whether the shipped
 * thresholds hold outside Twitter.
 *
 * Every (post, category) pair is one trial: the label is whether that post
 * carries that topic. AUC says how well the margin separates the two, which is
 * threshold-free and therefore comparable across platforms. Precision and
 * recall at each slider knot say whether the *shipped* thresholds land where
 * calibrate.ts claims.
 *
 *   node test/bench/report.mjs
 */
import { readFile } from 'node:fs/promises'
import { TOPICS } from './topics.mjs'
import { MARGIN_KNOTS } from '../../dist/calibrate.mjs'

const scores = JSON.parse(await readFile(new URL('./corpus/scores.json', import.meta.url), 'utf8'))
const ids = TOPICS.map((t) => t.id)

function pairs(rows, topic) {
  const out = []
  for (const r of rows) out.push({ y: r.topics.includes(topic) ? 1 : 0, m: r.margin[topic] })
  return out
}

/** Rank-based AUC, ties averaged. */
function auc(data) {
  const pos = data.filter((d) => d.y).length
  const neg = data.length - pos
  if (!pos || !neg) return null
  const sorted = [...data].sort((a, b) => a.m - b.m)
  let i = 0
  let rankSum = 0
  while (i < sorted.length) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1].m === sorted[i].m) j++
    const avg = (i + j + 2) / 2
    for (let k = i; k <= j; k++) if (sorted[k].y) rankSum += avg
    i = j + 1
  }
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg)
}

function prf(data, thr) {
  let tp = 0, fp = 0, fn = 0
  for (const d of data) {
    const hit = d.m >= thr
    if (hit && d.y) tp++
    else if (hit) fp++
    else if (d.y) fn++
  }
  const p = tp + fp ? tp / (tp + fp) : 0
  const r = tp + fn ? tp / (tp + fn) : 0
  return { p, r, f1: p + r ? (2 * p * r) / (p + r) : 0 }
}

/** The threshold that maximises F1, and the lowest one that still holds 90%
 *  precision -- the promise the top of the slider makes. */
function best(data) {
  const cuts = [...new Set(data.map((d) => d.m))].sort((a, b) => a - b)
  let f1 = { f1: -1 }, p90 = null
  for (const c of cuts) {
    const s = prf(data, c)
    if (s.f1 > f1.f1) f1 = { thr: c, ...s }
    if (s.p >= 0.9 && s.r > (p90?.r ?? -1)) p90 = { thr: c, ...s }
  }
  return { f1, p90 }
}

const pct = (x) => (x == null ? '  -- ' : x.toFixed(3))
const rows = []

console.log('\n== separation (AUC over every post x category pair) ==\n')
console.log('platform      posts  pairs   macro   ' + ids.map((i) => i.slice(0, 6).padStart(7)).join(''))
for (const [platform, data] of Object.entries(scores)) {
  const per = ids.map((t) => auc(pairs(data, t)))
  const got = per.filter((x) => x != null)
  const macro = got.reduce((a, b) => a + b, 0) / got.length
  rows.push({ platform, macro, posts: data.length })
  console.log(
    platform.padEnd(12),
    String(data.length).padStart(6),
    String(data.length * ids.length).padStart(6),
    '  ' + pct(macro),
    per.map((x) => pct(x).padStart(7)).join('')
  )
}

console.log('\n== the shipped slider, per platform ==\n')
console.log('platform      slider  thr      P      R     F1')
for (const [platform, data] of Object.entries(scores)) {
  const all = ids.flatMap((t) => pairs(data, t)).filter((d) => Number.isFinite(d.m))
  for (const [s, thr] of MARGIN_KNOTS) {
    const r = prf(all, thr)
    console.log(platform.padEnd(12), String(s).padStart(5), thr.toFixed(3).padStart(7),
      r.p.toFixed(3).padStart(7), r.r.toFixed(3).padStart(6), r.f1.toFixed(3).padStart(7))
  }
  console.log('')
}

console.log('== where the thresholds actually want to sit ==\n')
console.log('platform      bestF1@thr           P90 recall@thr')
for (const [platform, data] of Object.entries(scores)) {
  const all = ids.flatMap((t) => pairs(data, t)).filter((d) => Number.isFinite(d.m))
  const b = best(all)
  const p90 = b.p90 ? `R ${b.p90.r.toFixed(3)} @ ${b.p90.thr.toFixed(4)}` : 'never reaches P 0.90'
  console.log(platform.padEnd(12),
    `F1 ${b.f1.f1.toFixed(3)} @ ${b.f1.thr.toFixed(4)} (P ${b.f1.p.toFixed(2)} R ${b.f1.r.toFixed(2)})`.padEnd(20),
    ' ', p90)
}

console.log('\n== margin distribution (is the scale the same everywhere?) ==\n')
console.log('platform      mean+   mean-    gap')
for (const [platform, data] of Object.entries(scores)) {
  const all = ids.flatMap((t) => pairs(data, t)).filter((d) => Number.isFinite(d.m))
  const mean = (f) => { const v = all.filter(f).map((d) => d.m); return v.reduce((a, b) => a + b, 0) / v.length }
  const mp = mean((d) => d.y), mn = mean((d) => !d.y)
  console.log(platform.padEnd(12), mp.toFixed(4).padStart(6), mn.toFixed(4).padStart(7), (mp - mn).toFixed(4).padStart(7))
}
