import { test } from 'node:test'
import assert from 'node:assert/strict'
import esbuild from 'esbuild'

const { outputFiles } = await esbuild.build({ entryPoints: ['src/shared/lru.ts'], bundle: true, format: 'esm', write: false })
const { Lru, LruSet, KEEP } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`)

test('a day on an endless feed stays bounded', () => {
  const verdicts = new Lru()
  const counted = new LruSet()
  // A virtual list recycling its nodes through thousands of posts.
  for (let i = 0; i < 3000; i++) {
    verdicts.set(`post${i}`, [])
    counted.add(`post${i}`)
  }
  assert.equal(verdicts.size, KEEP)
  assert.equal(counted.size, KEEP)
  assert.ok(!verdicts.has('post0'), 'the oldest post is forgotten first')
  assert.ok(verdicts.has('post2999'))
})

test('a post seen again is kept as the newest', () => {
  const m = new Lru(3)
  m.set('a', 1).set('b', 2).set('c', 3)
  m.set('a', 1)
  m.set('d', 4)
  assert.deepEqual([...m.keys()], ['c', 'a', 'd'])
  const s = new LruSet(2)
  s.add('x').add('y').add('x').add('z')
  assert.deepEqual([...s], ['x', 'z'])
})
