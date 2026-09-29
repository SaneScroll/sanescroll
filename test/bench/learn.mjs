/**
 * Simulates a user correcting the filter and measures what each update rule
 * buys on posts the user never touched.
 *
 * Rows split three ways by index: a stream the simulated user scrolls through,
 * a validation third that picks thresholds and hyperparameters, and a test
 * third that is only reported. The user corrects only visible mistakes: a
 * hidden post that is off topic ("Not about"), or a shown post that is on
 * topic ("Hide posts like this").
 *
 *   node test/bench/learn.mjs [slug]
 */
import { TOPICS } from './topics.mjs'
import { load, dot, normalize, prototypes, negativeMean, prf, GRID } from './emb.mjs'

const slug = process.argv[2] ?? 'Xenova__gte-small.q8'
const E = await load(slug)
const d = E.dim
const protos = prototypes(E)
const neg = negativeMean(E)
const KS = [0, 1, 3, 5, 10, 20]
const SEEDS = 10

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 } }
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }

/** Each learner turns a set of corrections into a scoring function. */
const LEARNERS = {
  none: () => (st) => st.base,
  // Nudges the cut-off only: the baseline any smarter rule has to beat.
  threshold: ({ step }) => (st) => (r) => st.base(r) - step * (st.pos.length - st.neg.length),
  rocchio: ({ a, b }) => (st) => {
    if (!st.pos.length && !st.neg.length) return st.base
    const q = Float32Array.from(st.proto)
    const add = (rows, w) => { for (const r of rows) for (let k = 0; k < d; k++) q[k] += (w / rows.length) * st.X[r * d + k] }
    if (st.pos.length) add(st.pos, a)
    if (st.neg.length) add(st.neg, -b)
    const u = normalize(q)
    return (r) => dot(st.X, r * d, u, 0, d) - st.nm[r]
  },
  // Each example votes on posts that sit close to it; far posts are untouched.
  kernel: ({ beta, tau }) => (st) => (r) => {
    let s = st.base(r)
    const near = (rows) => rows.reduce((m, e) => Math.max(m, dot(st.X, r * d, st.X, e * d, d)), -1)
    const k = (c) => Math.max(0, c - tau) / (1 - tau)
    if (st.pos.length) s += beta * k(near(st.pos))
    if (st.neg.length) s -= beta * k(near(st.neg))
    return s
  }
}

const GRIDS = {
  none: [{}],
  threshold: [0.001, 0.002, 0.004, 0.008].map((step) => ({ step })),
  rocchio: [0.25, 0.5, 1].flatMap((a) => [0.25, 0.5, 1].map((b) => ({ a, b }))),
  kernel: [0.02, 0.05, 0.1].flatMap((beta) => [0.8, 0.85, 0.9].map((tau) => ({ beta, tau })))
}

function f1At(score, rows, labels, thr) { return prf(rows.map((r) => [score(r), labels[r]]), thr).f1 }

const results = {}
for (const [platform, P] of Object.entries(E.platforms)) {
  const X = P.X
  const nm = new Float32Array(P.n)
  for (let r = 0; r < P.n; r++) nm[r] = dot(X, r * d, neg, 0, d)
  const third = (m) => [...Array(P.n).keys()].filter((r) => r % 3 === m)
  const [stream, val, test] = [third(0), third(1), third(2)]
  for (const [ti, t] of TOPICS.entries()) {
    const labels = P.topics.map((ts) => (ts.includes(t.id) ? 1 : 0))
    if (!test.some((r) => labels[r]) || !stream.some((r) => labels[r])) continue
    const base = (r) => dot(X, r * d, protos[ti], 0, d) - nm[r]
    let thr = 0, best = -1
    for (const g of GRID) { const f = f1At(base, val, labels, g); if (f > best) { best = f; thr = g } }
    for (const [name, grid] of Object.entries(LEARNERS).map(([n, f]) => [n, GRIDS[n].map((h) => [h, f(h)])])) {
      for (const [h, make] of grid) {
        const key = `${name} ${JSON.stringify(h)}`
        const acc = (results[key] ??= {}); (acc[platform] ??= { val: KS.map(() => 0), test: KS.map(() => 0), n: 0, clicks: KS.map(() => 0) })
        for (let s = 0; s < SEEDS; s++) {
          const st = { X, nm, proto: protos[ti], base, pos: [], neg: [] }
          const order = shuffle([...stream], rng(s * 7919 + ti))
          let score = make(st), k = 0, seen = 0
          const record = (i) => {
            acc[platform].val[i] += f1At(score, val, labels, thr) / SEEDS
            acc[platform].test[i] += f1At(score, test, labels, thr) / SEEDS
            acc[platform].clicks[i] += seen / SEEDS
          }
          let next = 0
          record(next++)
          for (const r of order) {
            if (next >= KS.length) break
            seen++
            const hide = score(r) >= thr
            if (hide === !!labels[r]) continue
            ;(hide ? st.neg : st.pos).push(r)
            k++
            score = make(st)
            if (k === KS[next]) record(next++)
          }
          // A stream with fewer mistakes than requested keeps its last model.
          while (next < KS.length) record(next++)
        }
        acc[platform].n++
      }
    }
  }
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const platforms = Object.keys(E.platforms)
const avg = (acc, split, i) => mean(platforms.map((p) => acc[p][split][i] / acc[p].n))
const K5 = KS.indexOf(5)
console.log(`${slug}: macro F1 over topics, test third; hyperparameters picked on validation at k=5\n`)
console.log('learner    params                     ' + KS.map((k) => `k=${k}`.padStart(7)).join('') + '   ' + platforms.map((p) => p.slice(0, 7).padStart(8)).join(''))
for (const name of Object.keys(LEARNERS)) {
  const keys = Object.keys(results).filter((k) => k.startsWith(name + ' '))
  const pick = keys.sort((x, y) => avg(results[y], 'val', K5) - avg(results[x], 'val', K5))[0]
  const acc = results[pick]
  const row = KS.map((_, i) => avg(acc, 'test', i).toFixed(3).padStart(7)).join('')
  const per = platforms.map((p) => (acc[p].test[K5] / acc[p].n).toFixed(3).padStart(8)).join('')
  console.log(`${name.padEnd(10)} ${pick.slice(name.length + 1).padEnd(26)} ${row}   ${per}`)
}
console.log('\nposts scrolled before the k-th correction (none):', KS.map((_, i) => avg(results['none {}'], 'clicks', i).toFixed(0)).join(' '))
