import { test } from 'node:test'
import assert from 'node:assert/strict'
import esbuild from 'esbuild'

// Bundled here rather than read from dist: calibrate.mjs is only emitted for
// the bench build, and this must hold for a plain one.
const { outputFiles } = await esbuild.build({
  entryPoints: ['src/engine/calibrate.ts'],
  bundle: true,
  format: 'esm',
  write: false
})
const { thresholdFor, PLATFORM_OFFSETS, MARGIN_KNOTS } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`
)

test('the slider interpolates between the fitted knots and clamps outside them', () => {
  for (const [s, thr] of MARGIN_KNOTS) assert.equal(thresholdFor(s), thr)
  const [, a] = MARGIN_KNOTS[0]
  const [, b] = MARGIN_KNOTS[1]
  assert.ok(thresholdFor(12) < a && thresholdFor(12) > b)
  assert.equal(thresholdFor(-50), a)
  assert.equal(thresholdFor(150), MARGIN_KNOTS.at(-1)[1])
})

test('a higher sensitivity never raises the threshold', () => {
  for (let s = 1; s <= 100; s++) assert.ok(thresholdFor(s) <= thresholdFor(s - 1))
})

test('the platform offset shifts the threshold and an unknown platform does not', () => {
  for (const [platform, off] of Object.entries(PLATFORM_OFFSETS)) {
    assert.ok(Math.abs(thresholdFor(50, platform) - (thresholdFor(50) + off)) < 1e-9, platform)
  }
  assert.equal(thresholdFor(50, 'linkedin'), thresholdFor(50))
  assert.equal(thresholdFor(50, undefined), thresholdFor(50))
})

test('multi-part topics raise the threshold, one part leaves it alone', () => {
  assert.equal(thresholdFor(50, undefined, MARGIN_KNOTS, 1), thresholdFor(50))
  const two = thresholdFor(50, undefined, MARGIN_KNOTS, 2), five = thresholdFor(50, undefined, MARGIN_KNOTS, 5)
  assert.ok(thresholdFor(50) < two && two < five)
  assert.ok(five - thresholdFor(50) < 0.035)
})
