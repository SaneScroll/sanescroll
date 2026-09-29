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

const names = await esbuild.build({ entryPoints: ['src/engine/prompts.ts'], bundle: true, format: 'esm', write: false })
const { isName, mentions } = await import(
  `data:text/javascript;base64,${Buffer.from(names.outputFiles[0].text).toString('base64')}`
)

test('names are multi-word capitalised or acronyms, not single nouns', () => {
  for (const t of ['Elon Musk', 'BTS', 'Star Wars', 'Formula 1', 'COVID, lockdowns']) assert.ok(isName(t), t)
  for (const t of ['Trump', 'Politik', 'Fußball', 'crypto hype', 'K-pop', 'US election', '野球']) assert.ok(!isName(t), t)
})

test('a mention is a whole word, any part, any case', () => {
  assert.ok(mentions('Elon Musk, Tesla', 'new tesla recall'))
  assert.ok(mentions('BTS', 'BTS comeback!'))
  assert.ok(!mentions('BTS', 'subtests failing'))
  assert.ok(!mentions('Elon Musk', 'Musk said'))
})
