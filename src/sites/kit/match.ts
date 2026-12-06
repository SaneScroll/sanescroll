/**
 * Chrome match patterns (`https://*.example.com/*`), so a site's `hosts` can
 * route URLs as well as fill the manifest. Only the forms a site would list
 * are supported: a scheme or `*`, a host with an optional `*.` prefix, and a
 * path glob.
 * https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns
 */
export function matchesPattern(pattern: string, url: URL): boolean {
  const m = /^(\*|https?):\/\/(\*|(?:\*\.)?[^/*]+)(\/.*)$/.exec(pattern)
  if (!m) throw new Error(`not a supported match pattern: ${pattern}`)
  const [, scheme, host, path] = m as unknown as [string, string, string, string]
  const proto = url.protocol.slice(0, -1)
  if (scheme === '*' ? proto !== 'http' && proto !== 'https' : proto !== scheme) return false
  if (host !== '*') {
    if (host.startsWith('*.')) {
      const base = host.slice(2)
      if (url.hostname !== base && !url.hostname.endsWith(`.${base}`)) return false
    } else if (url.hostname !== host) return false
  }
  const glob = new RegExp(`^${path.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`)
  return glob.test(url.pathname + url.search)
}
