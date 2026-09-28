/**
 * Scores many engine configurations against the corpus without running the
 * model: probe.mjs recorded every similarity margins.mjs needs.
 *
 * Ranked by the worst platform's F1 at one shared threshold, because a slider
 * the user moves has to mean the same thing on every site.
 *
 *   node test/bench/sweep.mjs [> sweep.txt]
 */
import { data, build, auc, prf, GRID, NEG_BANKS, TEMPLATE_SETS, AGGS } from './margins.mjs'

function evaluate(cfg) {
  const built = build(cfg)
  const platforms = Object.keys(built)
  const flat = { fit: {}, hold: {} }
  for (const p of platforms) for (const h of ['fit', 'hold']) flat[h][p] = built[p][h].flat()
  // One threshold for every platform: the product ships one slider.
  let best = { thr: 0, worst: -1 }
  for (const thr of GRID) {
    const worst = Math.min(...platforms.map((p) => prf(flat.fit[p], thr).f1))
    if (worst > best.worst) best = { thr, worst }
  }
  const aucs = {}
  for (const p of platforms) {
    const per = built[p].hold.map(auc).filter((x) => !Number.isNaN(x))
    aucs[p] = per.reduce((a, b) => a + b, 0) / per.length
  }
  const at = Object.fromEntries(platforms.map((p) => [p, prf(flat.hold[p], best.thr)]))
  const hold = Math.min(...platforms.map((p) => at[p].f1))
  return { cfg, thr: best.thr, worst: best.worst, hold, aucs, at }
}

const configs = []
for (const templates of Object.keys(TEMPLATE_SETS))
  for (const negatives of Object.keys(NEG_BANKS))
    for (const agg of Object.keys(AGGS)) configs.push({ templates, negatives, agg })

const results = configs.map(evaluate).sort((a, b) => b.hold - a.hold)
const macro = (r) => Object.values(r.aucs).reduce((a, b) => a + b, 0) / Object.values(r.aucs).length

console.log(`${configs.length} configurations, ${Object.values(data.platforms).reduce((n, r) => n + r.length, 0)} posts\n`)
console.log('rank  templates  negatives  agg    thr     heldF1   macroAUC  ' + Object.keys(results[0].aucs).join('  '))
for (const [i, r] of results.slice(0, 15).entries()) {
  const per = Object.values(r.at).map((x) => x.f1.toFixed(3)).join('     ')
  console.log(
    `${String(i + 1).padStart(4)}  ${r.cfg.templates.padEnd(9)}  ${r.cfg.negatives.padEnd(9)}  ${r.cfg.agg.padEnd(5)}  ` +
      `${r.thr.toFixed(3)}  ${r.hold.toFixed(3)}    ${macro(r).toFixed(3)}     ${per}`
  )
}

const ship = results.find((r) => r.cfg.templates === 'shipped' && r.cfg.negatives === 'shipped' && r.cfg.agg === 'max')
console.log(`\nshipped config ranks ${results.indexOf(ship) + 1}/${results.length}: worst held-out F1 ${ship.hold.toFixed(3)} at thr ${ship.thr.toFixed(3)}, macro AUC ${macro(ship).toFixed(3)}`)
console.log('per platform on the held-out half at that threshold:')
for (const [p, v] of Object.entries(ship.at)) console.log(`  ${p.padEnd(11)} P ${v.p.toFixed(3)}  R ${v.r.toFixed(3)}  F1 ${v.f1.toFixed(3)}  AUC ${ship.aucs[p].toFixed(3)}`)
const win = results[0]
console.log(`\nbest config: templates=${win.cfg.templates} negatives=${win.cfg.negatives} agg=${win.cfg.agg}`)
for (const [p, v] of Object.entries(win.at)) console.log(`  ${p.padEnd(11)} P ${v.p.toFixed(3)}  R ${v.r.toFixed(3)}  F1 ${v.f1.toFixed(3)}  AUC ${win.aucs[p].toFixed(3)}`)
