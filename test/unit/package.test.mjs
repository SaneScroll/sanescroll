import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stat, readdir } from 'node:fs/promises'
import { ORT_FILES } from '../../build.mjs'

/** The package ships every byte a user downloads, and the ORT runtime is the
 *  largest part of it. A wildcard copy silently tripled it once. */
test('the ORT runtime ships exactly the pinned variants', async () => {
  const shipped = (await readdir('dist/ort')).sort()
  assert.deepEqual(shipped, [...ORT_FILES].sort())
})

test('no WebGPU or JSPI runtime is packaged', async () => {
  const shipped = await readdir('dist/ort')
  for (const f of shipped) {
    assert.ok(!/jsep|jspi/.test(f), `${f} is 17-28MB and this engine never uses it`)
  }
})

test('the package stays small enough to install', async () => {
  let total = 0
  const walk = async (dir) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = `${dir}/${e.name}`
      if (e.isDirectory()) await walk(p)
      else total += (await stat(p)).size
    }
  }
  await walk('dist')
  const mb = total / 1e6
  assert.ok(mb < 80, `package is ${mb.toFixed(0)}MB`)
})
