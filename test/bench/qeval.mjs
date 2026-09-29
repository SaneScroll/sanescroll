/**
 * Scores an embed.mjs dump against the hand-judged query set: the queries in
 * queries.mjs, run through the product's own templates and negative bank, over
 * the posts judged in corpus/qrels/qrels.json.
 *
 * Metrics cover judged posts only, and 0.5 (borderline) labels are left out.
 * A dump that predates corpus/multilingual.json gets that platform embedded
 * here with the dump's own model settings, so older dumps stay comparable.
 * Pools and labels come from qpools.mjs and a hand-judging pass.
 *
 *   node test/bench/qeval.mjs <slug> [--json] [--aspects]
 *
 * --aspects appends the related words in aspects.json to each topic, as a user
 * typing "crypto, bitcoin, NFTs" would. They were written without seeing the
 * judgments.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { NEGATIVE_BANK, expand, topicParts, isName, mentions } from '../../src/engine/prompts.ts'

import { MARGIN_KNOTS, PLATFORM_OFFSETS, thresholdFor } from '../../src/engine/calibrate.ts'
import { QUERIES, KINDS } from './queries.mjs'
import { dot, auc } from './emb.mjs'

const CORPUS = new URL('./corpus/', import.meta.url)
const EMB = new URL('./corpus/emb/', import.meta.url)
const QRELS = new URL('./corpus/qrels/', import.meta.url)
const MAX_TEXT = 1000
const BATCH = 32
/** Below this many judged positives, AP and best-F1 swing on a single post. */
const MIN_POS = 5

let extractor = null
async function embedTexts(meta, texts, prefix) {
  if (!extractor) {
    const { pipeline, env } = await import('@huggingface/transformers')
    env.localModelPath = new URL('../../models/', import.meta.url).pathname
    env.cacheDir = env.localModelPath
    extractor = await pipeline('feature-extraction', meta.repo, { dtype: meta.dtype })
  }
  const out = new Float32Array(texts.length * meta.dim)
  for (let i = 0; i < texts.length; i += BATCH) {
    const t = await extractor(texts.slice(i, i + BATCH).map((s) => prefix + s), { pooling: meta.pooling, normalize: true })
    out.set(t.data, i * meta.dim)
  }
  return out
}

const readVec = async (url) => { const b = await readFile(url); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4) }

/** Loads a dump. A platform the dump predates is embedded here with the dump's
 *  own settings and left out of its meta, which emb.mjs callers iterate. */
export async function loadDump(slug, need = ['multilingual']) {
  const meta = JSON.parse(await readFile(new URL(`${slug}.json`, EMB), 'utf8'))
  const platforms = {}
  for (const [p, m] of Object.entries(meta.platforms)) platforms[p] = { n: m.n, X: await readVec(new URL(`${slug}.${p}.bin`, EMB)) }
  for (const p of need) {
    if (platforms[p]) continue
    const rows = JSON.parse(await readFile(new URL(`${p}.json`, CORPUS), 'utf8'))
    const bin = new URL(`${slug}.${p}.bin`, EMB)
    let X = await readVec(bin).catch(() => null)
    if (X?.length !== rows.length * meta.dim) {
      console.error(`${slug}: embedding ${rows.length} ${p} posts`)
      X = await embedTexts(meta, rows.map((r) => r.text.slice(0, MAX_TEXT)), meta.doc ?? '')
      await writeFile(bin, Buffer.from(X.buffer))
    }
    platforms[p] = { n: rows.length, X }
  }
  return { meta, dim: meta.dim, platforms }
}

/** Every query's template vectors, then the negative bank; cached per dump and
 *  keyed by the exact texts, so editing queries.mjs or prompts.ts re-embeds. */
export async function queryVectors(E, slug, queries = QUERIES) {
  const parts = queries.map((q) => topicParts(q.text))
  const texts = [...parts.flat().flatMap(expand), ...NEGATIVE_BANK]
  const keyUrl = new URL(`${slug}.queries.json`, EMB), binUrl = new URL(`${slug}.queries.bin`, EMB)
  let V = null
  try {
    if (JSON.stringify(JSON.parse(await readFile(keyUrl, 'utf8'))) === JSON.stringify(texts)) V = await readVec(binUrl)
  } catch { /* first run */ }
  if (!V) {
    V = await embedTexts(E.meta, texts, E.meta.query ?? '')
    await writeFile(binUrl, Buffer.from(V.buffer))
    await writeFile(keyUrl, JSON.stringify(texts))
  }
  const d = E.dim, T = expand('').length
  const unit = (v) => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return v.map((x) => x / s) }
  let row = 0
  const partProto = () => {
    const v = new Float32Array(d)
    for (let j = 0; j < T; j++, row++) for (let k = 0; k < d; k++) v[k] += V[row * d + k]
    return unit(v)
  }
  const protos = parts.map((ps) => {
    const v = new Float32Array(d)
    for (const p of ps.map(partProto)) for (let k = 0; k < d; k++) v[k] += p[k]
    return unit(v)
  })
  const neg = new Float32Array(d), n0 = row
  for (let j = 0; j < NEGATIVE_BANK.length; j++) for (let k = 0; k < d; k++) neg[k] += V[(n0 + j) * d + k] / NEGATIVE_BANK.length
  return { protos, neg }
}

/** The product's margin: cosine to the prototype minus mean cosine to the bank. */
export function margin(E, Q, qi, platform, idx) {
  const { X } = E.platforms[platform], d = E.dim
  return dot(X, idx * d, Q.protos[qi], 0, d) - dot(X, idx * d, Q.neg, 0, d)
}

export function averagePrecision(pairs) {
  const s = [...pairs].sort((a, b) => b[0] - a[0])
  let hits = 0, sum = 0
  s.forEach(([, y], i) => { if (y) { hits++; sum += hits / (i + 1) } })
  return hits ? sum / hits : NaN
}

function f1At(pairs, thr) {
  let tp = 0, fp = 0, fn = 0
  for (const [s, y] of pairs) { if (s >= thr) y ? tp++ : fp++; else if (y) fn++ }
  return tp ? 2 * tp / (2 * tp + fp + fn) : 0
}

export function bestF1(pairs) {
  let best = { f1: 0, thr: Infinity }
  for (const [thr] of pairs) { const f1 = f1At(pairs, thr); if (f1 > best.f1) best = { f1, thr } }
  return best
}

const mean = (xs) => { const v = xs.filter((x) => !Number.isNaN(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN }

/** The multilingual corpus spans two sites; its rows carry which. */
async function sourcePlatforms() {
  const rows = JSON.parse(await readFile(new URL('multilingual.json', CORPUS), 'utf8'))
  return (p, i) => (p === 'multilingual' ? rows[i].platform : p)
}

export async function evaluate(slug, queries = QUERIES) {
  const qrels = JSON.parse(await readFile(new URL('qrels.json', QRELS), 'utf8'))
  const E = await loadDump(slug)
  const Q = await queryVectors(E, slug, queries)
  const site = await sourcePlatforms()
  const text = {}
  for (const p of Object.keys(E.platforms)) text[p] = JSON.parse(await readFile(new URL(`${p}.json`, CORPUS), 'utf8')).map((r) => r.text)
  const s50 = MARGIN_KNOTS.find(([s]) => s === 50)[1]
  const per = [], all = [], skipped = []
  queries.forEach((q, qi) => {
    const judged = qrels[q.id]
    if (!judged) return
    const pos = Object.values(judged).filter((l) => l === 1).length
    if (pos < MIN_POS) { skipped.push({ id: q.id, pos }); return }
    const pairs = [], shipped = [], name = isName(q.text)
    for (const [key, label] of Object.entries(judged)) {
      if (label === 0.5) continue
      const [p, i] = key.split(':'), idx = Number(i)
      const s = margin(E, Q, qi, p, idx)
      pairs.push([s, label === 1 ? 1 : 0])
      const named = name && mentions(q.text, text[p][idx])
      shipped.push([named ? Infinity : s - (PLATFORM_OFFSETS[site(p, idx)] ?? 0), label === 1 ? 1 : 0])
    }
    const best = bestF1(pairs)
    per.push({
      id: q.id, kind: q.kind, pos: pairs.filter(([, y]) => y).length, n: pairs.length,
      auc: auc(pairs.map(([s]) => s), pairs.map(([, y]) => y)),
      ap: averagePrecision(pairs), f1: best.f1, thr: best.thr,
      f1s50: f1At(shipped, thresholdFor(50, undefined, MARGIN_KNOTS, topicParts(q.text).length, name))
    })
    all.push(...pairs.map((x) => [...x, per.length - 1]))
  })
  // One threshold for every query, as a slider position gives.
  const global = bestF1(all)
  const byQuery = per.map((_, k) => all.filter((x) => x[2] === k))
  per.forEach((r, k) => { r.f1global = f1At(byQuery[k], global.thr) })
  const summary = (rows) => ({
    n: rows.length, auc: mean(rows.map((r) => r.auc)), ap: mean(rows.map((r) => r.ap)),
    f1: mean(rows.map((r) => r.f1)), f1global: mean(rows.map((r) => r.f1global)), f1s50: mean(rows.map((r) => r.f1s50))
  })
  const kinds = Object.fromEntries(KINDS.map((k) => [k, summary(per.filter((r) => r.kind === k))]))
  return { slug, per, skipped, kinds, overall: summary(per), global: { thr: global.thr, microF1: global.f1 }, s50 }
}

async function main() {
  const slug = process.argv[2]
  if (!slug) { console.error('usage: node test/bench/qeval.mjs <slug> [--json]'); process.exit(1) }
  let queries = QUERIES
  if (process.argv.includes('--aspects')) {
    const A = JSON.parse(await readFile(new URL('./aspects.json', import.meta.url), 'utf8'))
    queries = QUERIES.map((q) => (A[q.id] ? { ...q, text: `${q.text}, ${A[q.id]}` } : q))
  }
  const r = await evaluate(slug, queries)
  if (process.argv.includes('--json')) { console.log(JSON.stringify(r, null, 1)); return }
  const f = (x) => (Number.isNaN(x) ? '  -  ' : x.toFixed(3))
  console.log(`${slug}  (judged items only, 0.5 labels excluded)\n`)
  console.log('query           kind        pos/n    AUC    AP     F1best  thr     F1glob  F1@s50')
  for (const q of r.per) {
    console.log(`${q.id.padEnd(15)} ${q.kind.padEnd(10)} ${`${q.pos}/${q.n}`.padStart(7)}  ${f(q.auc)}  ${f(q.ap)}  ${f(q.f1)}   ${q.thr.toFixed(3).padStart(6)}  ${f(q.f1global)}   ${f(q.f1s50)}`)
  }
  console.log('\nkind         n   AUC    AP     F1best  F1glob  F1@s50')
  for (const [k, s] of [...Object.entries(r.kinds), ['OVERALL', r.overall]]) {
    console.log(`${k.padEnd(11)} ${String(s.n).padStart(2)}  ${f(s.auc)}  ${f(s.ap)}  ${f(s.f1)}   ${f(s.f1global)}   ${f(s.f1s50)}`)
  }
  console.log(`\nglobal threshold ${r.global.thr.toFixed(3)}: micro F1 ${f(r.global.microF1)}  (F1@s50 uses the shipped ${r.s50} + per-site offsets)`)
  if (r.skipped.length) console.log(`skipped, fewer than ${MIN_POS} judged positives: ${r.skipped.map((s) => `${s.id} (${s.pos})`).join(', ')}`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
