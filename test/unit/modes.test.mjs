import { test } from 'node:test'
import assert from 'node:assert/strict'
import esbuild from 'esbuild'

const { outputFiles } = await esbuild.build({
  stdin: {
    contents: `export * from './src/shared/modes.ts'; export { DEFAULT_SETTINGS } from './src/shared/types.ts'`,
    resolveDir: process.cwd(),
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: false
})
const M = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`)

const cat = (text, extra = {}) => ({ id: text, text, enabled: true, sensitivity: 50, action: 'collapse', ...extra })
const settings = (extra = {}) => ({ ...structuredClone(M.DEFAULT_SETTINGS), categories: [cat('crypto'), cat('golf', { enabled: false })], ...extra })

test('with no mode a site is filtered by the reader\'s enabled categories, as set', () => {
  const on = M.categoriesOn(settings(), 'reddit')
  assert.deepEqual(on.map((c) => [c.text, c.action]), [['crypto', 'collapse']])
})

test('focus removes the reader\'s matches and adds ad, repost and bait rules', () => {
  const on = M.categoriesOn(settings({ modes: { reddit: { id: 'focus' } } }), 'reddit')
  assert.deepEqual(on.map((c) => c.text), ['crypto', 'is:ad', 'is:repost', 'is:bait'])
  assert.ok(on.every((c) => c.action === 'vanish'))
  assert.ok(on.slice(1).every((c) => M.isModeCategory(c.id)))
  assert.deepEqual(M.categoriesOn(settings({ modes: { reddit: { id: 'focus' } } }), 'twitter').map((c) => c.text), ['crypto'],
    'a mode is per site')
})

test('spoiler shield uses the reader\'s words when given', () => {
  const [, shield] = M.categoriesOn(settings({ modes: { x: { id: 'spoilers' } } }), 'x')
  assert.equal(shield.text, M.SPOILERS)
  assert.equal(shield.action, 'blur')
  const [, own] = M.categoriesOn(settings({ modes: { x: { id: 'spoilers' } }, spoilers: 'Severance' }), 'x')
  assert.equal(own.text, 'Severance')
  assert.equal(M.labelOf(own), 'Possible spoiler')
})

test('a pause filters nothing until it runs out', () => {
  const now = 1_000_000
  const s = settings({ modes: { x: { id: 'pause', until: now + 1000 } } })
  assert.deepEqual(M.categoriesOn(s, 'x', now), [])
  assert.equal(M.modeOn(s, 'x', now + 1001).id, 'default')
  assert.deepEqual(M.categoriesOn(s, 'x', now + 1001).map((c) => c.text), ['crypto'])
})

test('the engine hears each active mode once, however many sites use it', () => {
  const s = settings({ modes: { x: { id: 'calm' }, reddit: { id: 'calm' }, hn: { id: 'pause', until: 0 } } })
  const texts = M.engineCategories(s).map((c) => c.text)
  assert.equal(texts.filter((t) => t.startsWith('rage bait')).length, 1)
  assert.equal(texts[0], 'crypto')
  assert.equal(texts.length, 4)
})
