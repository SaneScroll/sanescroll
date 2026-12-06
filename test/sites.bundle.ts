/**
 * The site registry and its presenters on `window`, so tests can run real site
 * code inside a page with none of the rest of the extension present. Built to
 * test/.build/sites.js by build.mjs; never shipped.
 */
import { SITES, siteFor, displayFor } from '../src/sites/index.js'
import type { Action } from '../src/sites/index.js'
import { textOf } from '../src/engine/engine.js'

declare global {
  interface Window {
    __sift: { SITES: typeof SITES; siteFor: typeof siteFor; textOf: typeof textOf }
    siftDemo(id: string, label: string, action: Action, revealed?: boolean): void
  }
}

// textOf is what the engine reads: the text and every field extract() found.
window.__sift = { SITES, siteFor, textOf }

/** Hides every `[data-sift-demo]` node with the presenter of site `id`. */
window.siftDemo = (id, label, action, revealed = false) => {
  const a = SITES.find((s) => s.id === id)
  if (!a) return
  const p = displayFor(a)
  for (const node of document.querySelectorAll('[data-sift-demo]')) {
    let open = revealed
    const draw = (): void => {
      node.toggleAttribute('data-sift-hidden', !open)
      p.render(node, { label, action, revealed: open }, { toggle: () => { open = !open; draw() }, wrong: () => { node.removeAttribute('data-sift-hidden'); p.clear(node); node.setAttribute('data-sift-cleared', '') } })
    }
    draw()
  }
}

declare global {
  interface Window {
    siftLive(label: string, action: Action, picks: number[], open: number[], host?: string): number
  }
}

/** Live-page variant: hides posts the site adapter itself finds, by index. */
window.siftLive = (label, action, picks, open, host) => {
  const a = siteFor(new URL(host ? `https://${host}/` : location.href))
  if (!a) return 0
  const p = displayFor(a)
  const nodes = a.posts(document)
  for (const i of [...picks, ...open]) {
    const node = nodes[i]
    if (!node) continue
    node.setAttribute('data-sift-shot', String(i))
    let revealed = open.includes(i)
    const draw = (): void =>
      p.render(node, { label, action, revealed }, { toggle: () => { revealed = !revealed; draw() }, wrong: () => p.clear(node) })
    draw()
  }
  return nodes.length
}
