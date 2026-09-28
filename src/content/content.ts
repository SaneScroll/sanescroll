import { adapterFor } from '../adapters/index.js'
import type { Adapter } from '../adapters/index.js'
import type { ClassifyResult, Settings, CategoryVerdict, Category, Stats } from '../shared/types.js'
import type { ToBackground, FromBackground } from '../shared/messages.js'
import { present, clear } from './present.js'

const PENDING_ATTR = 'data-sift-pending'
const KEY_ATTR = 'data-sift-key'

/** Verdicts are cached by post identity, not by element: virtualised feeds
 *  recycle nodes, and an element-keyed cache silently shows the previous
 *  post's verdict in a reused node. */
const verdicts = new Map<string, CategoryVerdict[]>()
const inFlight = new Set<string>()

/** Posts the reader chose to see anyway. Without this, the next repaint --
 *  and feeds repaint constantly -- immediately hides the post again. */
const revealed = new Set<string>()

/** Feeds repaint constantly, so a post is counted on the repaint that first
 *  hides it and never again. Buffered because a busy feed would otherwise send
 *  one message per card. */
const counted = new Set<string>()
let tally: Stats = {}
let flush: ReturnType<typeof setTimeout> | null = null

function bump(categoryId: string, field: 'hidden' | 'shown'): void {
  const t = (tally[categoryId] ??= { hidden: 0, shown: 0 })
  t[field]++
  flush ??= setTimeout(() => {
    const counts = tally
    tally = {}
    flush = null
    void send({ kind: 'count', counts })
  }, 2000)
}

let settings: Settings | null = null
let adapter: Adapter | null = null

function send(msg: ToBackground): Promise<FromBackground | undefined> {
  return chrome.runtime.sendMessage(msg).catch(() => undefined)
}

function categoryById(id: string) {
  return settings?.categories.find((c) => c.id === id) ?? null
}

function apply(node: Element, key: string, list: CategoryVerdict[]): void {
  node.removeAttribute(PENDING_ATTR)
  if (revealed.has(key)) {
    unhide(node)
    return
  }
  const hit = list.find((v) => v.matched)
  if (!hit) {
    unhide(node)
    return
  }
  const cat = categoryById(hit.categoryId)
  if (!cat || !cat.enabled) {
    unhide(node)
    return
  }
  if (!counted.has(key)) {
    counted.add(key)
    bump(cat.id, 'hidden')
  }
  collapse(node, key, cat, cat.action)
}

/** The element the feed measures is not always the post element. On X the
 *  post sits inside a virtualised cell, and collapsing the post alone leaves
 *  the cell at its old height with the strip floating inside it. */
function targetOf(node: Element): Element {
  return adapter?.target?.(node) ?? node
}

function unhide(node: Element): void {
  clear(targetOf(node))
  for (const el of adapter?.companions?.(node) ?? []) el.classList.remove('sift-gone')
}

function collapse(node: Element, key: string, cat: Category, action: 'collapse' | 'blur'): void {
  for (const el of adapter?.companions?.(node) ?? []) el.classList.add('sift-gone')
  present(targetOf(node), cat.text, action, () => {
    revealed.add(key)
    bump(cat.id, 'shown')
    unhide(node)
  })
}

/** Only posts that are on screen or just below it are worth classifying. */
const observer = new IntersectionObserver(
  (entries) => {
    const batch: { key: string; text: string }[] = []
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      const node = entry.target
      const key = node.getAttribute(KEY_ATTR)
      if (!key) continue
      observer.unobserve(node)
      const cached = verdicts.get(key)
      if (cached) {
        apply(node, key, cached)
        continue
      }
      if (inFlight.has(key)) continue
      const text = adapter?.extractText(node) ?? ''
      if (!text) {
        node.removeAttribute(PENDING_ATTR)
        continue
      }
      inFlight.add(key)
      batch.push({ key, text })
    }
    if (batch.length) void classify(batch)
  },
  { rootMargin: '600px 0px' }
)

async function classify(posts: { key: string; text: string }[]): Promise<void> {
  const reply = await send({ kind: 'classify', posts, ...(adapter ? { platform: adapter.id } : {}) })
  const results: ClassifyResult[] = reply?.kind === 'classified' ? reply.results : []
  for (const r of results) {
    verdicts.set(r.key, r.verdicts)
    inFlight.delete(r.key)
  }
  // Anything the engine did not answer must still be released, or the post
  // stays invisible for the life of the page.
  for (const p of posts) {
    inFlight.delete(p.key)
    if (!verdicts.has(p.key)) verdicts.set(p.key, [])
  }
  paint()
}

function paint(): void {
  if (!adapter) return
  for (const node of adapter.postNodes(document)) {
    const key = adapter.key(node)
    if (!key) continue
    const known = node.getAttribute(KEY_ATTR)
    if (known !== key) {
      // Node was recycled onto a different post: drop the old presentation.
      unhide(node)
      node.setAttribute(KEY_ATTR, key)
    }
    const cached = verdicts.get(key)
    if (cached) {
      apply(node, key, cached)
    } else if (!node.hasAttribute(PENDING_ATTR)) {
      if (settings?.hideFirst) node.setAttribute(PENDING_ATTR, '1')
      observer.observe(node)
    }
  }
}

function activeCategories(): boolean {
  return !!settings?.categories.some((c) => c.enabled && c.text.trim())
}

async function start(): Promise<void> {
  adapter = adapterFor(new URL(location.href))
  if (!adapter) return

  const reply = await send({ kind: 'getSettings' })
  if (reply?.kind === 'settings') settings = reply.settings
  if (!settings || settings.platforms[adapter.id] === false || !activeCategories()) return

  const run = () => paint()
  new MutationObserver(() => { queueMicrotask(run) }).observe(document.documentElement, {
    childList: true,
    subtree: true
  })
  run()
  document.addEventListener('DOMContentLoaded', run, { once: true })
}

chrome.runtime.onMessage.addListener((msg: FromBackground) => {
  if (msg.kind === 'settings') {
    settings = msg.settings
    verdicts.clear()
    revealed.clear()
    counted.clear()
    for (const n of document.querySelectorAll(`[${KEY_ATTR}]`)) unhide(n)
    paint()
  }
})

void start()
