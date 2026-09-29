import { test } from 'node:test'
import assert from 'node:assert/strict'
import esbuild from 'esbuild'

const { outputFiles } = await esbuild.build({
  entryPoints: ['src/engine/prompts.ts'],
  bundle: true,
  format: 'esm',
  write: false
})
const { topicParts, topicName } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`
)

test('a topic without separators is one part, unchanged', () => {
  assert.deepEqual(topicParts('  crypto hype '), ['crypto hype'])
  assert.equal(topicName('crypto hype'), 'crypto hype')
})

test('commas, semicolons and CJK commas split parts; empties drop', () => {
  assert.deepEqual(topicParts('crypto, bitcoin,, NFTs ,'), ['crypto', 'bitcoin', 'NFTs'])
  assert.deepEqual(topicParts('野球、プロ野球，甲子園'), ['野球', 'プロ野球', '甲子園'])
  assert.deepEqual(topicParts('a; b'), ['a', 'b'])
})

test('the name is the first part', () => {
  assert.equal(topicName('rage bait, outrage, drama'), 'rage bait')
  assert.equal(topicName(', crypto'), 'crypto')
  assert.equal(topicName('   '), '')
})
