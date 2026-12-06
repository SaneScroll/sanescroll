/** The manifest is generated from the site registry (build.mjs). These hold
 *  it to that: every site's hosts get the script, and a site's own stylesheet
 *  reaches its hosts and no others. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { loadSites } from '../../build.mjs'

const SITES = await loadSites()
const manifest = JSON.parse(readFileSync('dist/manifest.json', 'utf8'))
const [main, ...sheets] = manifest.content_scripts

test('the content script and shared CSS reach every site, at document_start', () => {
  const hosts = SITES.flatMap((s) => s.hosts)
  assert.deepEqual([...main.matches].sort(), [...new Set(hosts)].sort())
  assert.deepEqual([...manifest.host_permissions].sort(), [...new Set(hosts)].sort())
  assert.deepEqual(main.js, ['content.js'])
  assert.deepEqual(main.css, ['css/cleanscroll.css'])
  // Hide-first only works if the rule is in place before the host paints.
  assert.equal(main.run_at, 'document_start')
  assert.match(readFileSync('dist/css/cleanscroll.css', 'utf8'), /\[data-cleanscroll-pending='1'\]/)
})

test('a site stylesheet is injected on its own hosts only', () => {
  for (const s of SITES) {
    const has = existsSync(`src/sites/${s.id}/style.css`)
    const entry = sheets.find((e) => e.css?.includes(`css/${s.id}.css`))
    assert.equal(!!entry, has, `${s.id}: style.css and its manifest entry must go together`)
    if (!entry) continue
    assert.deepEqual(entry.matches, s.hosts)
    assert.equal(entry.js, undefined, 'a stylesheet entry must not inject the script a second time')
    assert.ok(existsSync(`dist/css/${s.id}.css`))
  }
  assert.equal(sheets.length, SITES.filter((s) => existsSync(`src/sites/${s.id}/style.css`)).length)
})
