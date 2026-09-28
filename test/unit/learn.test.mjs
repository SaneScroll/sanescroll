import { test } from 'node:test'
import assert from 'node:assert/strict'
import esbuild from 'esbuild'

const { outputFiles } = await esbuild.build({
  entryPoints: ['src/engine/learn.ts'],
  bundle: true,
  format: 'esm',
  write: false
})
const { adjust, BETA, TAU } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`
)

/** A unit vector at cosine `c` to e0, in the e0/e1 plane. */
const at = (c) => new Float32Array([c, Math.sqrt(1 - c * c), 0])
const e0 = at(1)

test('no corrections leaves the margin alone', () => {
  assert.deepEqual(adjust(e0, 0.05, undefined), { margin: 0.05 })
  assert.deepEqual(adjust(e0, 0.05, { pos: [], neg: [] }), { margin: 0.05 })
})

test('a correction below tau has no pull', () => {
  const r = adjust(e0, 0.05, { pos: [], neg: [at(TAU - 0.01)] })
  assert.equal(r.margin, 0.05)
  assert.equal(r.verdict, undefined)
})

test('pull grows linearly from tau and pos and neg pull opposite ways', () => {
  const c = TAU + (1 - TAU) / 2
  const down = adjust(e0, 0, { pos: [], neg: [at(c)] })
  const up = adjust(e0, 0, { pos: [at(c)], neg: [] })
  assert.ok(Math.abs(down.margin + BETA / 2) < 1e-6)
  assert.ok(Math.abs(up.margin - BETA / 2) < 1e-6)
})

test('a near-copy of a judged post takes the reader verdict outright', () => {
  assert.equal(adjust(e0, 0.5, { pos: [], neg: [e0] }).verdict, false)
  assert.equal(adjust(e0, -0.5, { pos: [e0], neg: [] }).verdict, true)
  // Judged both ways, "not about" wins: showing a post is the safer error.
  assert.equal(adjust(e0, 0.5, { pos: [e0], neg: [e0] }).verdict, false)
})
