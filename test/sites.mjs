/**
 * Every registered site with its test data, for the suites that loop over
 * sites. The registry (src/sites/index.ts) is the source of truth: a site's
 * folder is named by its id, and its test data lives in test/fixtures.mjs.
 */
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { loadSites } from '../build.mjs'

export async function sites() {
  return Promise.all((await loadSites()).map(async (site) => {
    const dir = `src/sites/${site.id}`
    const data = await import(pathToFileURL(`${dir}/test/fixtures.mjs`).href)
    const file = (name) => (existsSync(`${dir}/test/${name}`) ? `${dir}/test/${name}` : null)
    return {
      ...site,
      dir,
      feeds: data.feeds ?? [],
      samples: data.samples ?? [],
      routes: data.routes ?? [],
      captured: data.captured && { ...data.captured, file: file('captured.html') },
      replica: data.replica && { ...data.replica, file: file('replica.html') }
    }
  }))
}

/** A URL each host pattern must route to its site: `https://*.x.com/*` gives
 *  `https://www.x.com/`. */
export function sampleUrl(pattern) {
  const m = /^(\*|https?):\/\/(\*\.)?([^/]+)(\/.*)$/.exec(pattern)
  if (!m) throw new Error(`unsupported host pattern ${pattern}`)
  return `${m[1] === '*' ? 'https' : m[1]}://${m[2] ? 'www.' : ''}${m[3]}${m[4].replace(/\*/g, '')}`
}
