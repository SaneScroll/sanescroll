import { present, clear } from '../../src/content/present.js'
import { adapterFor } from '../../src/adapters/index.js'

declare global {
  interface Window {
    siftDemo(host: string, label: string, action: 'collapse' | 'blur'): void
  }
}

window.siftDemo = (host, label, action) => {
  const a = adapterFor(new URL(`https://${host}/`))
  for (const node of document.querySelectorAll('[data-sift-demo]')) {
    for (const el of a?.companions?.(node) ?? []) el.classList.add('sift-gone')
    present(a?.target?.(node) ?? node, label, action, () => {
      for (const el of a?.companions?.(node) ?? []) el.classList.remove('sift-gone')
      clear(a?.target?.(node) ?? node)
    })
  }
}
