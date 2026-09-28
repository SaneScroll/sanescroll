import { presenterFor } from '../../src/content/presenters/index.js'
import type { Action } from '../../src/content/presenters/index.js'
import { adapterFor } from '../../src/adapters/index.js'

declare global {
  interface Window {
    siftDemo(host: string, label: string, action: Action, revealed?: boolean): void
  }
}

window.siftDemo = (host, label, action, revealed = false) => {
  const a = adapterFor(new URL(`https://${host}/`))
  if (!a) return
  const p = presenterFor(a)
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
  const a = adapterFor(new URL(host ? `https://${host}/` : location.href))
  if (!a) return 0
  const p = presenterFor(a)
  const nodes = a.postNodes(document)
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
