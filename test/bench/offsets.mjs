/**
 * One slider position does not mean one precision: at s=50 the shared threshold
 * runs P 0.76 on twitter and P 0.41 on youtube, because a headline, a status
 * update and a video comment sit at different distances from the negative bank.
 *
 * This fits one additive offset per platform on the fit half and reports, on the
 * held-out half, how much of that spread a constant per-platform shift closes.
 *
 *   node test/bench/offsets.mjs [templates] [negatives] [agg]
 */
import { build, prf, GRID } from './margins.mjs'
import { TOPICS } from './topics.mjs'

const [templates = 'pool', negatives = 'all', agg = 'mean'] = process.argv.slice(2)
const TARGETS = [0.9, 0.75, 0.6, 0.45, 0.3]
const m = build({ templates, negatives, agg })
const names = Object.keys(m)
const flat = (half, p) => m[p][half].flat()

/** Lowest threshold whose precision still clears the target. */
function thrFor(pairs, target) {
  let best = GRID[GRID.length - 1]
  for (const t of GRID) if (prf(pairs, t).p >= target) { best = t; break }
  return best
}

const shared = TARGETS.map((t) => thrFor(names.flatMap((p) => flat('fit', p)), t))
const offset = {}
for (const p of names) {
  const own = TARGETS.map((t) => thrFor(flat('fit', p), t))
  offset[p] = own.reduce((s, x, i) => s + (x - shared[i]), 0) / TARGETS.length
}

console.log(`config: templates=${templates} negatives=${negatives} agg=${agg}`)
console.log(`${TOPICS.length} categories, ${names.length} platforms\n`)
console.log('fitted offsets (added to the shared threshold):')
for (const p of names) console.log(`  ${p.padEnd(11)} ${offset[p] >= 0 ? '+' : ''}${offset[p].toFixed(4)}`)

const show = (label, thrOf) => {
  const rows = names.map((p) => ({ p, ...prf(flat('hold', p), thrOf(p)) }))
  const ps = rows.map((r) => r.p)
  const f1 = rows.map((r) => r.f1)
  console.log(
    `  ${label.padEnd(10)} P spread ${(Math.max(...ps) - Math.min(...ps)).toFixed(2)}` +
    `  worst F1 ${Math.min(...f1).toFixed(3)}  macro F1 ${(f1.reduce((a, b) => a + b, 0) / f1.length).toFixed(3)}` +
    `  ${rows.map((r) => `${r.p.toFixed(2)}`).join(' ')}`
  )
}

console.log(`\nheld out, per slider knot (${names.join(' ')}):`)
TARGETS.forEach((t, i) => {
  console.log(`target P ${t}`)
  show('shared', () => shared[i])
  show('offset', (p) => shared[i] + offset[p])
})
