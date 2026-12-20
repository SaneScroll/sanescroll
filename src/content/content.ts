import { siteFor, displayFor } from '../sites/index.js'
import type { Site, Display } from '../sites/index.js'
import type { ClassifyResult, Settings, CategoryVerdict, Category, Stats, Post } from '../shared/types.js'
import type { ToBackground, FromBackground, ToPage, PageSite } from '../shared/messages.js'
import { categoriesOn, engineCategories, modeOn, labelOf, isModeCategory } from '../shared/modes.js'
import { textOf } from '../engine/engine.js'
import { compile } from '../engine/rules.js'
import { Lru, LruSet } from '../shared/lru.js'
import { mountUi, type Ui } from './ui/ui.js'
import type { Page, Entry, PreviewResult } from './ui/page.js'

const PENDING_ATTR = 'data-sanescroll-pending'
/** Set on every post SaneScroll is hiding, whatever the site's presenter draws. */
const HIDDEN_ATTR = 'data-sanescroll-hidden'
const KEY_ATTR = 'data-sanescroll-key'
/** Set once a post has its verdict, whichever way it went. */
const JUDGED_ATTR = 'data-sanescroll-judged'
/** Set on a post hidden only by the filter the reader is still writing. */
const PREVIEW_ATTR = 'data-sanescroll-preview'

/** How long a post may stay invisible while the engine judges it. Past this
 *  it is shown unjudged, and a late verdict collapses it where it stands: a
 *  feed that flashes is better than a feed left blank. */
const BUDGET_MS = 1200
/** The budget while the engine has not answered yet. The page asks for the
 *  model as it starts loading (see start), so a cold model loads while the
 *  site draws its own skeleton, and posts wait for it instead of flashing:
 *  a feed whose posts arrive a moment late reads as loading, a post that
 *  shows and then folds away reads as broken. */
const COLD_BUDGET_MS = 3500
/** Posts this far outside the viewport are judged before they scroll in. */
const MARGIN_PX = 1500
/** Posts a preview reads, nearest the viewport first. A language model is
 *  billed per post, and three requests are plenty to show what a filter
 *  catches. */
const PREVIEW_POSTS = { local: 80, llm: 36 }
/** Posts judged within this long of the last request wait and go with the
 *  next one: a flick scrolls posts in over several frames, and one message
 *  (and one batched pass through the model) beats one per frame. */
const BATCH_MS = 32
/** Changes to the page outside the feed (a sidebar, a clock, a badge) are
 *  looked at no more often than this. They are almost never posts, and a
 *  live page makes hundreds a second. */
const FAR_MS = 400
/** An added subtree this size is looked at at once wherever it lands: it
 *  could be a new view, or a thread of posts. A counter or a tooltip is not. */
const BIG = 12

/** Verdicts are cached by post identity, not by element: virtualised feeds
 *  recycle nodes, and an element-keyed cache silently shows the previous
 *  post's verdict in a reused node. */
const verdicts = new Lru<string, CategoryVerdict[]>()
/** Posts sent to the engine, and when. */
const inFlight = new Map<string, number>()
/** Bumped whenever the categories change, so a reply judged against the old
 *  ones is dropped rather than painted. */
let generation = 0

/** Posts the reader chose to see anyway. Without this, the next repaint --
 *  and feeds repaint constantly -- immediately hides the post again. */
const revealed = new LruSet<string>()

/** Kept so a correction can say which post it was, and a rescore can re-send
 *  what is on screen without reading the DOM again. */
const posts = new Lru<string, Post>()

/** Posts the reader said were not about a topic, with the categories they
 *  said it of. Held here as well as in the engine, so the post opens at once
 *  rather than after a rescore. */
const cleared = new Lru<string, Set<string>>()

/** What SaneScroll filtered on this page, and under which category: what its own
 *  control counts and lists. Kept after a virtual feed drops the node, so a
 *  removed post can still be found and brought back. */
const hits = new Lru<string, Category>()

/** The filter the reader is typing into SaneScroll's control, and the posts on the
 *  page it would hide. Drawn like any other filter until it is added or
 *  dropped, and never counted. */
let draft: Category | null = null
let previewHits = new Set<string>()
let previewSeq = 0
let previewOf = 0

/** Nodes already handed to the observer, so a repaint does not queue them
 *  twice. Replaced, not cleared, when the categories change. */
let watching = new WeakSet<Element>()
/** Nodes that had no text when judged. They are retried on every repaint, so
 *  they are never hidden while waiting, or an image post would flicker. */
let blank = new WeakSet<Element>()

/** Whether the engine answers inside the budget. Null until it is known: a
 *  model loading from cold is waited on for the cold budget. False only for an
 *  engine that is slow when loaded (a remote language model), whose posts are
 *  shown at once and folded when their verdict lands. */
let warm: boolean | null = null
/** When each post was first held, so a post whose words have not arrived yet
 *  is held for the budget too, not shown empty and folded when they come. */
const heldSince = new WeakMap<Element, number>()

function budget(): number {
  return warm === null ? COLD_BUDGET_MS : BUDGET_MS
}

/** Feeds repaint constantly, so a post is counted on the repaint that first
 *  hides it and never again. Buffered because a busy feed would otherwise send
 *  one message per card. */
const counted = new LruSet<string>()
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
let site: Site | null = null
let display: Display | null = null
let ui: Ui | null = null

/** The categories that filter this page, by id: the reader's own, as the
 *  site's feed mode has them hide, and the mode's. */
let here = new Map<string, Category>()
let pauseEnds: ReturnType<typeof setTimeout> | null = null

/** The structural rules among the categories (`@someone`, `site:`, `is:ad`),
 *  compiled from the same list, in the same order, as the engine's router
 *  compiles them, so a post one of them settles is answered here, in
 *  microseconds, with the verdict the router would give, and never sent. */
let rules: { id: string; test: (post: Post) => boolean }[] = []

/** What the router would answer without its backend: a rule's hit, or
 *  nothing for a post with no words (only a rule can judge one). Undefined
 *  when the post needs the engine. */
function settle(post: Post): CategoryVerdict[] | undefined {
  const hit = rules.find((r) => r.test(post))
  if (hit) return [{ categoryId: hit.id, score: 1, matched: true, by: 'rule' }]
  return textOf(post) ? undefined : []
}

/** Set when what SaneScroll's control shows may have changed, so a repaint
 *  that changed nothing does not redraw it. */
let uiDirty = false

function send(msg: ToBackground): Promise<FromBackground | undefined> {
  return chrome.runtime.sendMessage(msg).catch(() => undefined)
}

/** Works out what filters this page from the settings. A pause ends on its
 *  own, so the page sets a timer to pick the feed up again when it does. */
function refresh(): void {
  here = new Map(site && settings ? categoriesOn(settings, site.id).map((c) => [c.id, c]) : [])
  rules = []
  for (const category of settings ? engineCategories(settings) : []) {
    if (!category.enabled || !category.text.trim()) continue
    const rule = compile(category.text)
    if (rule) rules.push({ id: category.id, test: rule.test })
  }
  if (pauseEnds) clearTimeout(pauseEnds)
  pauseEnds = null
  const until = site && settings?.modes?.[site.id]?.until
  if (until && until > Date.now()) {
    pauseEnds = setTimeout(() => { refresh(); changed() }, Math.min(until - Date.now() + 50, 2 ** 31 - 1))
  }
}

/** Whether SaneScroll runs on this site at all. */
function on(): boolean {
  return !!site && !!settings && settings.platforms[site.id] !== false
}

/** Whether there is anything to do on this page. Checked on every repaint, so
 *  the observers can stay attached while the filter list is empty, and the
 *  first category added reaches tabs that are already open. */
function enabled(): boolean {
  return on() && (here.size > 0 || !!draft)
}

/** The category that hides a post, if any: the first of its verdicts that
 *  matched and still filters this page, else the filter being written. */
function decide(key: string, list: CategoryVerdict[]): Category | null {
  const not = cleared.get(key)
  for (const v of list) {
    const cat = v.matched && !not?.has(v.categoryId) ? here.get(v.categoryId) : undefined
    if (cat) return cat
  }
  return draft && previewHits.has(key) ? draft : null
}

/** Draws a verdict. A post that stays as it is (most of them, on most
 *  repaints) costs attribute reads and no writes. */
function apply(node: Element, key: string, list: CategoryVerdict[]): void {
  if (node.hasAttribute(PENDING_ATTR)) node.removeAttribute(PENDING_ATTR)
  if (!node.hasAttribute(JUDGED_ATTR)) node.setAttribute(JUDGED_ATTR, '')
  const cat = decide(key, list)
  if (!cat) {
    if (hits.delete(key)) uiDirty = true
    unhide(node)
    return
  }
  if (cat !== draft) {
    if (hits.get(key) !== cat) {
      hits.set(key, cat)
      uiDirty = true
    }
    if (!counted.has(key)) {
      counted.add(key)
      bump(cat.id, 'hidden')
    }
  }
  hide(node, key, cat)
}

function unhide(node: Element): void {
  if (node.hasAttribute(HIDDEN_ATTR)) node.removeAttribute(HIDDEN_ATTR)
  if (node.hasAttribute(PREVIEW_ATTR)) node.removeAttribute(PREVIEW_ATTR)
  // Returns at once for a post nothing was drawn on.
  display?.clear(node)
}

function hide(node: Element, key: string, cat: Category): void {
  const preview = cat === draft
  const open = revealed.has(key)
  node.toggleAttribute(HIDDEN_ATTR, !open)
  node.toggleAttribute(PREVIEW_ATTR, preview)
  // A filter being written that will remove posts shows them dimmed: the
  // reader is choosing, and has to see what they are choosing.
  const action = preview && cat.action === 'vanish' ? 'dim' : cat.action
  const p = posts.get(key)
  const from = p && { author: p.author, handle: p.handle, community: p.community, domain: p.linkDomain }
  display?.render(node, { key, label: labelOf(cat), action, revealed: open, from }, {
    toggle: () => reveal(key, !revealed.has(key)),
    wrong: () => wrong(key)
  })
}

/** Shows a hidden post, or hides an opened one again. */
function reveal(key: string, open: boolean): void {
  const cat = hits.get(key)
  if (open === revealed.has(key)) return
  if (open) {
    revealed.add(key)
    if (cat) bump(cat.id, 'shown')
  } else {
    revealed.delete(key)
  }
  const node = locate(key)
  if (node) apply(node, key, verdicts.get(key) ?? [])
  changed()
}

/** The reader says a hidden post is not about its category. The engine
 *  learns from it; the post opens now rather than after the rescore. */
function wrong(key: string): void {
  const cat = hits.get(key)
  const node = locate(key)
  // A filter still being written learns nothing: the reader rewords it.
  if (!cat) {
    previewHits.delete(key)
  } else {
    let not = cleared.get(key)
    if (!not) cleared.set(key, (not = new Set()))
    not.add(cat.id)
    revealed.delete(key)
    const post = posts.get(key)
    const text = post && textOf(post)
    if (text) void send({ kind: 'correct', categoryId: cat.id, text, as: 'neg' })
  }
  if (node) apply(node, key, verdicts.get(key) ?? [])
  else hits.delete(key)
  changed()
}

function locate(key: string): Element | null {
  return document.querySelector(`[${KEY_ATTR}="${CSS.escape(key)}"]`)
}

/** Only posts that are on screen or just below it are worth classifying. */
const observer = new IntersectionObserver(
  (entries) => judge(entries.filter((e) => e.isIntersecting).map((e) => e.target)),
  { rootMargin: `${MARGIN_PX}px 0px` }
)

/** Whether a post is on screen or within the margin. Asked directly because
 *  the observer reports nothing in a window the browser is not drawing: an
 *  occluded window, or a tab opened in the background. */
function near(node: Element): boolean {
  const r = node.getBoundingClientRect()
  if (!r.width && !r.height) return false
  return r.bottom >= -MARGIN_PX && r.top <= innerHeight + MARGIN_PX
}

function judge(nodes: Element[]): void {
  const batch: Post[] = []
  for (const node of nodes) {
    observer.unobserve(node)
    const key = node.getAttribute(KEY_ATTR)
    if (!key) continue
    const cached = verdicts.get(key)
    if (cached) {
      apply(node, key, cached)
      continue
    }
    if (inFlight.has(key)) continue
    const post = posts.get(key) ?? read(node, key)
    if (!post) {
      // Text often arrives after the card does (YouTube draws the thumbnail
      // first): try again when it changes. A held post stays held until the
      // budget runs out, so it is never shown, then folded.
      watching.delete(node)
      const since = heldSince.get(node)
      if (since === undefined || performance.now() - since >= budget()) {
        node.removeAttribute(PENDING_ATTR)
        blank.add(node)
      }
      continue
    }
    posts.set(key, post)
    const local = settle(post)
    if (local) {
      verdicts.set(key, local)
      apply(node, key, local)
      continue
    }
    inFlight.set(key, performance.now())
    readFrom.set(key, node)
    batch.push(post)
  }
  if (batch.length) enqueue(batch)
}

/** The node each post in flight was read from, so its verdict is drawn
 *  there without a walk of the whole feed. */
const readFrom = new Map<string, Element>()
let queue: Post[] = []
let queueTimer: ReturnType<typeof setTimeout> | null = null
let lastSent = -Infinity

/** Sends at once if nothing went in the last BATCH_MS, else with whatever
 *  else arrives before then: the first post of a flick waits for nothing. */
function enqueue(batch: Post[]): void {
  queue.push(...batch)
  if (queueTimer) return
  const wait = lastSent + BATCH_MS - performance.now()
  if (wait <= 0) flushQueue()
  else queueTimer = setTimeout(flushQueue, wait)
}

function flushQueue(): void {
  queueTimer = null
  const batch = queue
  queue = []
  lastSent = performance.now()
  if (batch.length) void classify(batch, true)
}

/** The post as the engine sees it: the site's text, plus whatever fields it
 *  can read. A site that fails to read its fields still has its text judged.
 *  A post with no words but a known author, place or ad marker goes to the
 *  rules alone. Null means there is nothing at all to judge yet. */
function read(node: Element, key: string): Post | null {
  if (!site) return null
  const post: Post = { key, text: site.text(node) }
  if (site.extract) {
    try {
      Object.assign(post, site.extract(node), { key, text: post.text })
    } catch {
      // A site's markup moved under its reader: judge the text alone.
    }
  }
  const known = post.handle || post.community || post.linkDomain || post.isPromoted || post.isRepost
  return textOf(post) || known ? post : null
}

async function classify(batch: Post[], judged = false): Promise<void> {
  const asked = generation
  const sent = performance.now()
  const reply = await send({ kind: 'classify', posts: batch, ...(site ? { platform: site.id } : {}) })
  if (asked !== generation) return
  const results: ClassifyResult[] = reply?.kind === 'classified' ? reply.results : []
  if (results.length && performance.now() - sent < BUDGET_MS) warm = true
  else if (results.length) { if (warm !== null) warm = false; void checkWarm() }
  for (const r of results) verdicts.set(r.key, r.verdicts)
  // Anything the engine did not answer must still be released, or the post
  // stays invisible for the life of the page.
  const nodes: Element[] = []
  for (const p of batch) {
    inFlight.delete(p.key)
    if (!verdicts.has(p.key)) verdicts.set(p.key, [])
    const node = readFrom.get(p.key)
    readFrom.delete(p.key)
    if (node?.isConnected && node.getAttribute(KEY_ATTR) === p.key) nodes.push(node)
  }
  // Posts judged from the observer are drawn where they were read; a rescore
  // re-sent what is on screen, which may be anywhere.
  if (judged) paint(nodes)
  else paint()
}

/** The post's key, marking the node with it. A node a virtual feed recycled
 *  onto another post drops what was drawn for the old one. */
function keyOf(node: Element): string | null {
  const key = site?.key(node)
  if (!key) return null
  if (node.getAttribute(KEY_ATTR) !== key) {
    unhide(node)
    node.removeAttribute(PENDING_ATTR)
    node.removeAttribute(JUDGED_ATTR)
    watching.delete(node)
    blank.delete(node)
    node.setAttribute(KEY_ATTR, key)
    uiDirty = true
  }
  return key
}

/** Where the feed's posts live: the closest element holding all of them.
 *  Changes outside it are seldom posts, and are looked at less often. */
let feedRoot: Element | null = null

function rootOf(list: Element[]): Element | null {
  let root = list[0]?.parentElement ?? null
  for (const node of list) while (root && !root.contains(node)) root = root.parentElement
  // One post says little about where the next one goes.
  if (list.length === 1) root = root?.parentElement ?? root
  return root
}

/** Draws what is known and starts judging what is not. With no argument,
 *  every post on the page; given posts, only those, which is what a change
 *  inside a post or a verdict arriving needs. */
function paint(only?: Element[]): void {
  if (!site || !enabled()) return
  watchDom()
  const list = only ? only.filter((n) => n.isConnected) : site.posts(document)
  if (!only) feedRoot = rootOf(list)
  const fresh: Element[] = []
  for (const node of list) {
    const key = keyOf(node)
    if (!key) continue
    const cached = verdicts.get(key)
    if (cached) {
      apply(node, key, cached)
      continue
    }
    // Not judged yet, but caught by the filter being written.
    if (draft && previewHits.has(key)) hide(node, key, draft)
    else if (node.hasAttribute(PREVIEW_ATTR)) unhide(node)
    if (!watching.has(node)) fresh.push(node)
  }
  if (fresh.length) uiDirty = true
  if (uiDirty) changed()
  if (!fresh.length) return
  // With only a filter being written, there is nothing to hold posts back for.
  const hold = !!settings?.hideFirst && warm !== false && here.size > 0
  // A tab that is not drawn gets no observer callbacks, so what is near the
  // viewport is measured there, before anything below writes. A drawn tab
  // never measures: the observer reports these posts after the next layout,
  // the one the browser does anyway.
  const due = document.visibilityState === 'hidden' ? fresh.filter(near) : []
  for (const node of fresh) {
    watching.add(node)
    if (hold && !blank.has(node) && !node.hasAttribute(PREVIEW_ATTR)) pend(node)
    observer.observe(node)
  }
  if (due.length) judge(due)
}

let sweeping: ReturnType<typeof setTimeout> | null = null

function pend(node: Element): void {
  node.setAttribute(PENDING_ATTR, '1')
  if (!heldSince.has(node)) heldSince.set(node, performance.now())
  sweeping ??= setTimeout(sweep, BUDGET_MS / 3)
}

/** The fail-safe behind hide-first. Shows every post the engine has kept
 *  waiting past the budget, and judges waiting posts near the viewport that
 *  the observer has not reported. Runs while any post is waiting on the
 *  engine; posts far down the page wait for the observer instead. */
function sweep(): void {
  if (sweeping) clearTimeout(sweeping)
  sweeping = null
  const now = performance.now()
  const late: Element[] = []
  const due: Element[] = []
  let waiting = false
  for (const node of document.querySelectorAll(`[${PENDING_ATTR}]`)) {
    const key = node.getAttribute(KEY_ATTR)
    const sent = key ? inFlight.get(key) : undefined
    if (sent === undefined) {
      if (near(node)) due.push(node)
    } else if (now - sent >= budget()) {
      late.push(node)
    } else {
      waiting = true
    }
  }
  // Slow while loaded, or still loading: the engine document says which.
  if (late.length && warm !== null) { warm = false; void checkWarm() }
  for (const node of late) node.removeAttribute(PENDING_ATTR)
  judge(due)
  if (waiting || due.length) sweeping = setTimeout(sweep, BUDGET_MS / 3)
}

/** Drops everything SaneScroll drew. Used when the page has nothing left to filter. */
function reset(): void {
  generation++
  verdicts.clear()
  inFlight.clear()
  revealed.clear()
  counted.clear()
  hits.clear()
  observer.disconnect()
  watchDom()
  queue = []
  readFrom.clear()
  watching = new WeakSet()
  blank = new WeakSet()
  for (const n of document.querySelectorAll(`[${KEY_ATTR}]`)) {
    unhide(n)
    n.removeAttribute(PENDING_ATTR)
    n.removeAttribute(JUDGED_ATTR)
    n.removeAttribute(KEY_ATTR)
  }
  changed()
}

/** Tells SaneScroll's control the page changed, at most once a frame. */
let changing = false
function changed(): void {
  uiDirty = false
  if (changing || !ui) return
  changing = true
  requestAnimationFrame(() => {
    changing = false
    ui?.update()
  })
}

let started = false

/** The site's own page-level setup runs once, the first time there is
 *  something to filter, so a page with no categories carries no listeners. */
function begin(): void {
  if (started || !site || !enabled()) return
  started = true
  site.start?.()
}

/** SaneScroll's control on the page: shown wherever SaneScroll runs, filters or not, as
 *  it is where the first filter can be written. */
function syncUi(): void {
  if (on() && site && !ui) ui = mountUi(page(site))
  else if (!on() && ui) { ui.destroy(); ui = null }
  else ui?.update()
}

/** The site this page is. A host SaneScroll ships for is known from the address,
 *  before the page exists. Anywhere else the script runs only because the
 *  reader turned SaneScroll on there, and the page has to be read to tell. */
async function recognise(): Promise<Site | null> {
  const url = new URL(location.href)
  const listed = siteFor(url)
  if (listed) return listed
  if (document.readyState === 'loading') {
    await new Promise((done) => document.addEventListener('DOMContentLoaded', done, { once: true }))
  }
  return siteFor(url, document)
}

let attached = false

async function start(): Promise<void> {
  site = await recognise()
  if (!site) return
  display = displayFor(site)

  const [reply] = await Promise.all([send({ kind: 'getSettings' }), checkWarm()])
  if (reply?.kind === 'settings') settings = reply.settings
  refresh()
  // The model loads while the site loads, not when its first post arrives.
  if (enabled() && !warm) void send({ kind: 'warm' }).then(checkWarm)
  begin()
  whenBody(syncUi)
  if (attached) return paint()
  attached = true

  // Attached whatever the settings say: enabled() gates each repaint, so a
  // category added later filters this tab without a reload.
  let url = location.href
  let queued = false
  /** Whether the next repaint walks the whole feed, or only `touched`. */
  let full = false
  const touched = new Set<Element>()
  let far: ReturnType<typeof setTimeout> | null = null
  const run = () => {
    queued = false
    if (location.href !== url) {
      // Single-page navigation: the new view's posts are judged at once
      // rather than when the observer gets to them, and the control counts
      // the new view only.
      url = location.href
      full = false
      touched.clear()
      hits.clear()
      uiDirty = true
      paint()
      sweep()
      return
    }
    if (full) {
      full = false
      touched.clear()
      return paint()
    }
    const nodes = [...touched]
    touched.clear()
    paint(nodes)
  }
  // Live feeds change hundreds of times a second (timers, counters, video
  // progress). All of it is coalesced into one repaint per frame, before the
  // frame is drawn, so a new post is never seen unjudged; a background tab
  // that draws no frames falls back to a timer.
  const schedule = () => {
    if (queued) return
    queued = true
    let frame = 0
    const go = () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      if (queued) run()
    }
    frame = requestAnimationFrame(go)
    const timer = setTimeout(go, 100)
  }
  // What each change asks for is worked out from the records alone, without
  // reading any post: see triage.
  domWatcher = new MutationObserver((records) => {
    // A full repaint is already coming: nothing here can ask for more. This
    // is most of the records while a page loads, one per element parsed.
    if (full && queued) return
    if (location.href !== url) return schedule()
    for (const r of records) {
      if (full) break
      const what = triage(r)
      if (!what) continue
      if (what === 'feed') full = true
      else if (what === 'far') far ??= setTimeout(() => { far = null; full = true; schedule() }, FAR_MS)
      else if (!full) touched.add(what)
    }
    if (full || touched.size) schedule()
  })
  watchDom()
  addEventListener('popstate', () => { full = true; schedule() })
  // A tab opened in the background, or a window uncovered, is judged on the
  // spot instead of on the observer's first frame.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sweep()
  })
  paint()
  document.addEventListener('DOMContentLoaded', () => paint(), { once: true })
}

/** The observer on the page, connected only while there is something to
 *  filter here, so a page SaneScroll is idle on pays nothing for it. */
let domWatcher: MutationObserver | null = null
let domWatched = false

function watchDom(): void {
  const want = enabled()
  if (!domWatcher || want === domWatched) return
  domWatched = want
  if (want) domWatcher.observe(document.documentElement, { childList: true, subtree: true })
  else domWatcher.disconnect()
}

/**
 * What a change to the page asks of SaneScroll, read off the record alone:
 *
 *   null     nothing: SaneScroll's own nodes, a counter's text ticking, or
 *            text changing in a post that already has its verdict
 *   a post   that post only: an element came or went inside it (a node a
 *            virtual feed recycled gets a new link, so it is keyed again),
 *            or text arrived in a post that had none when it was read
 *   'feed'   a full repaint this frame: elements came or went in the feed,
 *            or anything big arrived anywhere
 *   'far'    a full repaint soon: a small change outside the feed
 *
 * A miss here leaves a post unjudged until the next change, so where it is
 * unsure it asks for more, not less.
 */
function triage(r: MutationRecord): Element | 'feed' | 'far' | null {
  const target = r.target instanceof Element ? r.target : r.target.parentElement
  if (!target || ours(target)) return null
  let elements = false
  let big = false
  for (const n of r.addedNodes) {
    if (!(n instanceof Element) || ours(n)) continue
    elements = true
    if (n.getElementsByTagName('*').length >= BIG) { big = true; break }
  }
  if (!elements) {
    for (const n of r.removedNodes) {
      if (n instanceof Element && !ours(n)) { elements = true; break }
    }
  }
  const post = target.closest(`[${KEY_ATTR}]`)
  if (post && !big) {
    if (elements) return post
    return post.hasAttribute(JUDGED_ATTR) ? null : post
  }
  if (!elements) return null
  if (big || !feedRoot?.isConnected || feedRoot.contains(target) || target.contains(feedRoot)) return 'feed'
  return 'far'
}

/** SaneScroll's own elements carry its class first; a post it marked keeps
 *  the host's classes first, and its key. */
function ours(n: Node): boolean {
  if (n.nodeType === Node.TEXT_NODE) return !!n.parentElement && ours(n.parentElement)
  if (!(n instanceof Element)) return false
  return n.id === 'sanescroll-ui' || (n.classList[0]?.startsWith('sanescroll-') === true && !n.hasAttribute(KEY_ATTR))
}

/** The control needs a body to measure the page's colours from. */
function whenBody(fn: () => void): void {
  if (document.body) fn()
  else document.addEventListener('DOMContentLoaded', fn, { once: true })
}

/** Asks whether the model is already loaded, so the first page after a
 *  browser start is not held blank while it boots. */
async function checkWarm(): Promise<void> {
  const status = await send({ kind: 'engineStatus' })
  if (status?.kind !== 'status') return
  if (status.remote) warm = false
  else if (status.state === 'ready') warm = true
}

/** Re-judges what is on screen after a correction. Old verdicts stay up until
 *  the new ones land, so nothing flashes hidden in between. */
function rescore(): void {
  if (!site) return
  const batch: Post[] = []
  for (const node of site.posts(document)) {
    const key = node.getAttribute(KEY_ATTR)
    const post = key ? posts.get(key) : undefined
    if (!key || !post || inFlight.has(key)) continue
    inFlight.set(key, performance.now())
    batch.push(post)
  }
  const live = new Set(batch.map((p) => p.key))
  for (const key of verdicts.keys()) if (!live.has(key)) verdicts.delete(key)
  if (batch.length) void classify(batch)
}

/** Settings arrived: from the background after any change, or written here
 *  by the control, which applies them before the round trip so nothing it
 *  just hid flashes back. */
function applySettings(next: Settings): void {
  settings = next
  refresh()
  syncUi()
  if (!enabled()) return reset()
  begin()
  // What is on screen keeps its old verdict, under the new categories'
  // names and actions, until the new verdicts land: a change of setting
  // must not blank the feed while it is re-judged.
  generation++
  inFlight.clear()
  paint()
  rescore()
  if (!warm) void send({ kind: 'warm' })
}

/** Every post on the page, nearest the viewport first. */
function postsByDistance(): { node: Element; key: string }[] {
  if (!site) return []
  const mid = innerHeight / 2
  return site.posts(document)
    .map((node) => {
      const r = node.getBoundingClientRect()
      return { node, key: keyOf(node), d: r.width || r.height ? Math.abs((r.top + r.bottom) / 2 - mid) : Infinity }
    })
    .filter((p): p is { node: Element; key: string; d: number } => !!p.key && p.d !== Infinity)
    .sort((a, b) => a.d - b.d)
}

/** Shows what a filter being written would hide here, and returns how many
 *  of the posts read it caught. Null when a newer draft overtook this one. */
async function preview(next: Category | null): Promise<PreviewResult | null> {
  const seq = ++previewSeq
  uiDirty = true
  if (!site || !next?.text.trim()) {
    draft = null
    previewHits = new Set()
    // With no other filter, paint() has nothing to do and would leave these.
    for (const node of document.querySelectorAll(`[${PREVIEW_ATTR}]`)) {
      const key = node.getAttribute(KEY_ATTR)
      if (!key || !decide(key, verdicts.get(key) ?? [])) unhide(node)
    }
    paint()
    return null
  }
  // Only the way it hides changed: what it catches is already known.
  if (draft && draft.text === next.text && draft.sensitivity === next.sensitivity) {
    draft = next
    paint()
    return { hits: previewHits.size, of: previewOf, answered: true }
  }
  const cap = settings?.engine.backend === 'llm' ? PREVIEW_POSTS.llm : PREVIEW_POSTS.local
  const batch: Post[] = []
  for (const { node, key } of postsByDistance().slice(0, cap)) {
    const post = posts.get(key) ?? read(node, key)
    if (!post) continue
    posts.set(key, post)
    batch.push(post)
  }
  const reply = await send({ kind: 'preview', posts: batch, category: next, platform: site.id })
  if (seq !== previewSeq) return null
  const results = reply?.kind === 'classified' ? reply.results : []
  draft = next
  previewOf = batch.length
  previewHits = new Set(results.filter((r) => r.verdicts.some((v) => v.matched)).map((r) => r.key))
  for (const key of previewHits) if (!hits.has(key)) revealed.delete(key)
  paint()
  return { hits: previewHits.size, of: batch.length, answered: results.length > 0 }
}

/** Writes new settings: applied here at once, then saved and sent to every
 *  other tab by the background. */
function save(next: Settings): void {
  applySettings(next)
  void send({ kind: 'setSettings', settings: next })
}

/** Marks posts as hidden by a category the reader has just added, until the
 *  engine's own verdicts arrive, so they do not flash back in between. */
function seed(keys: Iterable<string>, cat: Category): void {
  for (const key of keys) {
    const list = (verdicts.get(key) ?? []).filter((v) => v.categoryId !== cat.id)
    verdicts.set(key, [{ categoryId: cat.id, score: 1, matched: true }, ...list])
    cleared.get(key)?.delete(cat.id)
    revealed.delete(key)
  }
}

/** Adds a filter. A topic keeps what its preview caught hidden while the
 *  engine catches up; a rule (`@someone`, a domain) is tested here at once. */
function add(cat: Category): void {
  if (!settings) return
  const rule = compile(cat.text)
  const caught = rule?.exclusive
    ? [...posts.values()].filter((p) => rule.test(p)).map((p) => p.key)
    : draft?.text.trim() === cat.text.trim() ? [...previewHits] : []
  draft = null
  previewHits = new Set()
  previewSeq++
  seed(caught, cat)
  save({ ...settings, categories: [...settings.categories, cat] })
}

/** "Less like this" on a post, for one of the reader's categories: the
 *  engine learns the post as an example, and the post goes now. */
function lessLike(key: string, categoryId: string): void {
  const post = posts.get(key)
  const text = post && textOf(post)
  const cat = here.get(categoryId)
  if (!text || !cat) return
  seed([key], cat)
  const node = locate(key)
  if (node) apply(node, key, verdicts.get(key)!)
  changed()
  void send({ kind: 'correct', categoryId, text, as: 'pos' })
}

function entries(): Entry[] {
  return [...hits].map(([key, cat]) => {
    const post = posts.get(key)
    const snippet = (post?.title || post?.text || post?.linkTitle || post?.quotedText || post?.mediaAlt?.[0] || '').trim()
    return {
      key,
      categoryId: cat.id,
      label: labelOf(cat),
      action: cat.action,
      snippet: snippet.length > 140 ? `${snippet.slice(0, 140)}…` : snippet,
      author: post?.handle ? `@${post.handle}` : post?.author ?? '',
      revealed: revealed.has(key),
      present: !!locate(key)
    }
  })
}

/** What SaneScroll's control can see and do on this page. */
function page(s: Site): Page {
  return {
    site: s,
    settings: () => settings,
    categories: () => [...here.values()],
    mode: () => (settings ? modeOn(settings, s.id) : null),
    save,
    count: () => hits.size,
    entries,
    reveal,
    wrong,
    locate,
    preview,
    add,
    lessLike,
    at: (el) => {
      const node = el.closest(`[${KEY_ATTR}]`)
      const key = node?.getAttribute(KEY_ATTR)
      return node && key ? { node, key, hidden: node.hasAttribute(HIDDEN_ATTR) } : null
    },
    post: (key) => posts.get(key) ?? null,
    hiddenBy: (key) => hits.get(key) ?? null,
    isOwn: (id) => !isModeCategory(id),
    openOptions: () => void send({ kind: 'openOptions' })
  }
}

/** The menu click arrives after the menu closes, so the post under the
 *  pointer has to be remembered when the menu opens. */
let menuPost: Element | null = null

function hideLike(categoryId: string, selection?: string): void {
  const key = menuPost?.getAttribute(KEY_ATTR)
  const post = key ? (posts.get(key) ?? (menuPost ? read(menuPost, key) : null)) : null
  const text = (post && textOf(post)) || selection?.trim()
  if (!text) return
  if (key && post) {
    posts.set(key, post)
    return lessLike(key, categoryId)
  }
  void send({ kind: 'correct', categoryId, text, as: 'pos' })
}

function listen(): void {
  document.addEventListener('contextmenu', (e) => {
    menuPost = e.target instanceof Element ? e.target.closest(`[${KEY_ATTR}]`) : null
  }, true)

  chrome.runtime.onMessage.addListener((msg: FromBackground | ToPage, _sender, respond: (r: PageSite) => void) => {
    if (msg.kind === 'which') return respond(site ? { kind: 'site', id: site.id, label: site.label } : { kind: 'none' })
    if (msg.kind === 'off') {
      reset()
      ui?.destroy()
      ui = null
      site = null
      display = null
      return
    }
    if (msg.kind === 'rescore') return rescore()
    if (msg.kind === 'hideLike') return hideLike(msg.categoryId, msg.selection)
    if (msg.kind === 'settings') {
      // This tab's own change, already applied, coming back from the round trip.
      if (JSON.stringify(msg.settings) === JSON.stringify(settings)) return
      applySettings(msg.settings)
    }
  })
}

declare global {
  /** Set by the copy of this script already running in the page. */
  var sanescrollAgain: (() => void) | undefined
}

// The script can arrive twice: from its registration, and from the reader
// turning SaneScroll back on in a tab that already has it. The second copy only
// wakes the first.
if (globalThis.sanescrollAgain) {
  globalThis.sanescrollAgain()
} else {
  globalThis.sanescrollAgain = () => { if (!site) void start() }
  listen()
  void start()
}
