/**
 * Fits the sensitivity slider's knots to the corpus. Each knot is a precision
 * target, so moving the slider trades precision for recall along a measured
 * curve rather than along round numbers.
 *
 * Precision is pooled over every platform: one threshold has to serve all six,
 * and the per-platform spread printed underneath is what that costs.
 *
 *   node test/bench/refit.mjs [templates] [negatives] [agg]
 */
import { build, prf, GRID } from './margins.mjs'

const [templates = 'shipped', negatives = 'shipped', agg = 'max'] = process.argv.slice(2)
const built = build({ templates, negatives, agg })
const platforms = Object.keys(built)

// The knots are fitted on one half and reported on the other, the same split
// the sweep chooses configurations on.
const fit = platforms.flatMap((p) => built[p].fit.flat())
const hold = Object.fromEntries(platforms.map((p) => [p, built[p].hold.flat()]))
const all = Object.values(hold).flat()

const TARGETS = [
  [0, 0.9],
  [25, 0.75],
  [50, 0.6],
  [75, 0.45],
  [100, 0.3]
]

/** The highest threshold is the strictest, so walk down and stop at the first
 *  one that still clears the target: that is the most recall at that precision. */
function knotFor(target) {
  let chosen = GRID[GRID.length - 1]
  for (const thr of [...GRID].reverse()) {
    if (prf(fit, thr).p >= target) chosen = thr
    else break
  }
  return chosen
}

console.log(`config: templates=${templates} negatives=${negatives} agg=${agg}`)
console.log(`${all.length} held-out pairs across ${platforms.length} platforms\n`)
console.log('export const MARGIN_KNOTS: readonly Knot[] = [')
const rows = []
for (const [s, target] of TARGETS) {
  const thr = knotFor(target)
  const held = prf(all, thr)
  rows.push([s, thr, target, held])
  console.log(`  [${s}, ${thr.toFixed(4)}],`)
}
console.log(']\n')

console.log('slider  thr      target P  held P  held R  held F1')
for (const [s, thr, target, held] of rows) {
  console.log(
    `s=${String(s).padEnd(5)} ${thr.toFixed(4).padStart(7)}  ${target.toFixed(2).padStart(8)}  ` +
      `${held.p.toFixed(3)}   ${held.r.toFixed(3)}   ${held.f1.toFixed(3)}`
  )
}

console.log('\nwhat one threshold costs per platform (held out):')
for (const [s, thr] of rows) {
  const per = platforms.map((p) => `${p} ${prf(hold[p], thr).p.toFixed(2)}`).join('  ')
  console.log(`s=${String(s).padEnd(5)} P: ${per}`)
}
