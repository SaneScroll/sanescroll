import { DEFAULT_SETTINGS, type Settings, type ClassifyResult, type Stats, type Feedback } from '../shared/types.js'
import { KEEP } from '../engine/learn.js'
import { topicName } from '../engine/prompts.js'
import type { EngineStatus, ToBackground, ToOffscreen } from '../shared/messages.js'
import { engineCategories } from '../shared/modes.js'

const OFFSCREEN_PATH = 'offscreen.html'
let creating: Promise<void> | null = null

/** Idempotent: the worker may be restarted at any time while the document
 *  already exists, and createDocument throws on a duplicate. */
async function hasOffscreen(): Promise<boolean> {
  const existing = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType]
  })
  return existing.length > 0
}

/** Whether the engine document is known to exist, so a classify does not
 *  ask Chrome for its contexts every time. Cleared when a message to it
 *  fails, and with the worker. */
let offscreenReady = false

async function ensureOffscreen(): Promise<void> {
  if (offscreenReady) return
  if (await hasOffscreen()) { offscreenReady = true; return }
  if (creating) { await creating; return }
  // A new document starts empty, whatever this worker last sent the old one.
  categoriesPushed = ''
  synced = false
  creating = chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: ['WORKERS' as chrome.offscreen.Reason],
      justification: 'Runs the local classification model; the service worker is terminated on idle.'
    })
    .then(() => { offscreenReady = true })
    .finally(() => { creating = null })
  await creating
}

/**
 * What the classify path needs, kept in memory: it runs for every batch of
 * posts on every page, and storage is a round trip each read. Each is
 * dropped when its storage key changes, from here or from any other page
 * (storage.onChanged), and where this worker writes it, before reading it
 * back, as onChanged arrives later. The worker forgets all of it when it
 * stops, so a stale copy cannot outlive a restart.
 */
let settingsCache: Promise<Settings> | null = null
let feedbackCache: Promise<Feedback> | null = null
let keyCache: Promise<string> | null = null
/** Whether the engine has the categories as they stand: no signature is
 *  worked out on the classify path until something changes. */
let synced = false

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  if ('settings' in changes) settingsCache = null
  if ('feedback' in changes) feedbackCache = null
  if (KEY in changes) keyCache = null
  if ('settings' in changes || 'feedback' in changes || KEY in changes) synced = false
})

function getSettings(): Promise<Settings> {
  settingsCache ??= readSettings().catch((err) => { settingsCache = null; throw err })
  return settingsCache
}

async function readSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get('settings')
  const stored = got['settings'] as Partial<Settings> | undefined
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    engine: { ...DEFAULT_SETTINGS.engine, ...stored?.engine, llm: { ...DEFAULT_SETTINGS.engine.llm, ...stored?.engine?.llm } },
    modes: { ...stored?.modes }
  }
}

async function toOffscreen<T>(msg: object): Promise<T | null> {
  await ensureOffscreen()
  try {
    return (await chrome.runtime.sendMessage({ target: 'offscreen', ...msg })) as T
  } catch {
    // The document is gone (Chrome closed it, or it crashed): the next
    // message looks again, and makes a new one with the categories.
    offscreenReady = false
    synced = false
    return null
  }
}

let categoriesPushed = ''

function getFeedback(): Promise<Feedback> {
  feedbackCache ??= chrome.storage.local.get('feedback')
    .then((got) => (got['feedback'] as Feedback | undefined) ?? {})
    .catch((err) => { feedbackCache = null; throw err })
  return feedbackCache
}

/** Writes the feedback and keeps the copy in memory in step. */
async function setFeedback(feedback: Feedback): Promise<void> {
  feedbackCache = Promise.resolve(feedback)
  synced = false
  await chrome.storage.local.set({ feedback })
}

/** The language-model API key lives under its own storage key, never in
 *  Settings: settings are broadcast to every tab, and a content script has
 *  no use for the key. */
const KEY = 'llmKey'

function getKey(): Promise<string> {
  keyCache ??= chrome.storage.local.get(KEY)
    .then((got) => (got[KEY] as string | undefined) ?? '')
    .catch((err) => { keyCache = null; throw err })
  return keyCache
}

/** The engine judges every post against the reader's categories and those of
 *  any feed mode on for some site; each page keeps the verdicts that apply to
 *  it (src/shared/modes.ts). */
async function syncCategories(settings: Settings): Promise<void> {
  if (synced) return
  const active = engineCategories(settings)
  const all = await getFeedback()
  const feedback: Feedback = {}
  for (const c of active) if (all[c.id]?.topic === c.text) feedback[c.id] = all[c.id]!
  const engine = settings.engine ?? DEFAULT_SETTINGS.engine
  const apiKey = engine.backend === 'llm' ? await getKey() : ''
  const sig = JSON.stringify([active.map((c) => [c.id, c.text, c.sensitivity]), feedback, engine, apiKey])
  if (sig === categoriesPushed) { synced = true; return }
  const msg: ToOffscreen = { kind: 'setCategories', categories: active, feedback, engine, ...(apiKey ? { apiKey } : {}) }
  const res = await toOffscreen<{ ok: boolean }>(msg)
  if (res?.ok) {
    categoriesPushed = sig
    synced = true
  }
}

async function broadcast(msg: object): Promise<void> {
  for (const t of await chrome.tabs.query({})) {
    if (t.id === undefined) continue
    chrome.tabs.sendMessage(t.id, msg).catch(() => {})
  }
}

async function getStats(): Promise<Stats> {
  const got = await chrome.storage.local.get('stats')
  return (got['stats'] as Stats | undefined) ?? {}
}

/**
 * Sites the reader turned SaneScroll on for, beyond the ones it ships for. The
 * manifest's content scripts cover those; every other host SaneScroll may read gets
 * the same script registered here, and the page works out which site it is
 * (`detect` in src/sites/). The registration persists across sessions, but
 * Chrome drops it when the extension updates or reloads, so the worker checks
 * it each time it starts, as well as when the permissions change.
 */
const GRANTED = 'sanescroll-granted'
const GRANTED_CSS = ['css/sanescroll.css', 'css/granted.css']

function listedHosts(): string[] {
  return [...new Set((chrome.runtime.getManifest().content_scripts ?? []).flatMap((c) => c.matches ?? []))]
}

async function grantedHosts(): Promise<string[]> {
  const listed = new Set(listedHosts())
  const { origins = [] } = await chrome.permissions.getAll()
  return origins.filter((o) => !listed.has(o))
}

/** One at a time: the worker's start and the event that woke it both ask,
 *  and two registrations under one id fail. */
let granting: Promise<void> = Promise.resolve()
function syncGranted(): Promise<void> {
  granting = granting.then(registerGranted).catch((err) => console.warn('SaneScroll: sites you added', err))
  return granting
}

async function registerGranted(): Promise<void> {
  const matches = await grantedHosts()
  const [current] = await chrome.scripting.getRegisteredContentScripts({ ids: [GRANTED] })
  if (!matches.length) {
    if (current) await chrome.scripting.unregisterContentScripts({ ids: [GRANTED] })
    return
  }
  // Granting every site must not run a second copy where the manifest's runs.
  const excludeMatches = listedHosts()
  const same = (a: string[] = [], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))
  if (current && same(current.matches, matches) && same(current.excludeMatches, excludeMatches)) return
  const script: chrome.scripting.RegisteredContentScript = {
    id: GRANTED,
    matches,
    excludeMatches,
    js: ['content.js'],
    css: GRANTED_CSS,
    runAt: 'document_start',
    persistAcrossSessions: true
  }
  await (current ? chrome.scripting.updateContentScripts([script]) : chrome.scripting.registerContentScripts([script]))
}

/** A registration reaches pages loaded after it. The tab the reader turned
 *  SaneScroll on from is already open, so it gets the script now. */
async function startIn(origins: string[]): Promise<void> {
  const listed = new Set(listedHosts())
  const url = origins.filter((o) => !listed.has(o))
  if (!url.length) return
  for (const tab of await chrome.tabs.query({ url })) {
    if (tab.id === undefined) continue
    const target = { tabId: tab.id }
    await chrome.scripting.insertCSS({ target, files: GRANTED_CSS }).catch(() => {})
    await chrome.scripting.executeScript({ target, files: ['content.js'] }).catch(() => {})
  }
}

chrome.permissions.onAdded.addListener(({ origins = [] }) => {
  void syncGranted().then(() => startIn(origins))
  void getSettings().then(syncMenus)
})
chrome.permissions.onRemoved.addListener(() => {
  void syncGranted()
  void getSettings().then(syncMenus)
})
void syncGranted()

const MENU = 'sanescroll-like'

async function syncMenus(settings: Settings): Promise<void> {
  await chrome.contextMenus.removeAll()
  const cats = settings.categories.filter((c) => c.enabled && c.text.trim())
  if (!cats.length) return
  const base = {
    contexts: ['page', 'selection', 'link', 'image', 'video'] as chrome.contextMenus.ContextType[],
    documentUrlPatterns: [...listedHosts(), ...(await grantedHosts())]
  }
  if (cats.length === 1) {
    chrome.contextMenus.create({ ...base, id: `${MENU}:${cats[0]!.id}`, title: `Hide posts like this (${topicName(cats[0]!.text)})` })
    return
  }
  chrome.contextMenus.create({ ...base, id: MENU, title: 'Hide posts like this' })
  for (const c of cats) chrome.contextMenus.create({ ...base, parentId: MENU, id: `${MENU}:${c.id}`, title: topicName(c.text) })
}

chrome.runtime.onInstalled.addListener(() => {
  void getSettings().then(syncMenus)
})

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const id = String(info.menuItemId)
  if (!id.startsWith(`${MENU}:`) || tab?.id === undefined) return
  chrome.tabs.sendMessage(
    tab.id,
    { kind: 'hideLike', categoryId: id.slice(MENU.length + 1), selection: info.selectionText },
    { frameId: info.frameId ?? 0 }
  ).catch(() => {})
})

chrome.runtime.onMessage.addListener((msg: ToBackground, sender, respond) => {
  if ((msg as { target?: string }).target === 'offscreen') return false
  ;(async () => {
    switch (msg.kind) {
      case 'getSettings':
        respond({ kind: 'settings', settings: await getSettings() })
        return
      case 'setSettings': {
        await chrome.storage.local.set({ settings: msg.settings })
        settingsCache = null
        synced = false
        // Read back, so every tab gets fields an older writer left out.
        const settings = await getSettings()
        await syncCategories(settings)
        await syncMenus(settings)
        await broadcast({ kind: 'settings', settings })
        respond({ kind: 'settings', settings })
        return
      }
      case 'count': {
        const stats = await getStats()
        for (const [id, c] of Object.entries(msg.counts)) {
          const s = (stats[id] ??= { hidden: 0, shown: 0 })
          s.hidden += c.hidden
          s.shown += c.shown
        }
        await chrome.storage.local.set({ stats })
        respond(undefined)
        return
      }
      case 'correct': {
        const settings = await getSettings()
        const cat = engineCategories(settings).find((c) => c.id === msg.categoryId)
        if (!cat) { respond(undefined); return }
        const feedback = await getFeedback()
        let f = feedback[cat.id]
        if (f?.topic !== cat.text) f = feedback[cat.id] = { topic: cat.text, pos: [], neg: [] }
        const other = msg.as === 'pos' ? f.neg : f.pos
        const i = other.indexOf(msg.text)
        if (i >= 0) other.splice(i, 1)
        const list = f[msg.as]
        if (!list.includes(msg.text)) list.push(msg.text)
        if (list.length > KEEP) list.splice(0, list.length - KEEP)
        await setFeedback(feedback)
        await syncCategories(settings)
        await broadcast({ kind: 'rescore' })
        respond({ kind: 'feedback', feedback })
        return
      }
      case 'getFeedback':
        respond({ kind: 'feedback', feedback: await getFeedback() })
        return
      case 'forget': {
        const feedback = await getFeedback()
        delete feedback[msg.categoryId]
        await setFeedback(feedback)
        await syncCategories(await getSettings())
        await broadcast({ kind: 'rescore' })
        respond({ kind: 'feedback', feedback })
        return
      }
      case 'engineStatus': {
        // Every page asks this as it loads; with no engine document there is
        // no model, and creating one to say so would load it for nothing.
        const { engine } = await getSettings()
        const idle: EngineStatus = { state: 'idle', detail: '', backend: engine.backend, remote: false }
        if (!(await hasOffscreen())) { respond({ kind: 'status', ...idle }); return }
        const res = await toOffscreen<EngineStatus>({ kind: 'status' })
        respond({ kind: 'status', ...idle, ...res })
        return
      }
      case 'warm': {
        const settings = await getSettings()
        if (engineCategories(settings).length) await syncCategories(settings)
        respond(undefined)
        return
      }
      case 'setKey': {
        if (msg.key.trim()) await chrome.storage.local.set({ [KEY]: msg.key.trim() })
        else await chrome.storage.local.remove(KEY)
        keyCache = null
        synced = false
        await syncCategories(await getSettings())
        respond({ kind: 'key', present: !!msg.key.trim() })
        return
      }
      case 'checkEngine': {
        await syncCategories(await getSettings())
        const res = await toOffscreen<{ ok: boolean; error?: string; check?: { ok: boolean; detail: string; ms: number } }>({ kind: 'check' })
        const check = res?.check ?? { ok: false, detail: res?.error ?? 'SaneScroll’s engine did not answer.', ms: 0 }
        respond({ kind: 'checked', ...check })
        return
      }
      case 'hasKey':
        respond({ kind: 'key', present: !!(await getKey()) })
        return
      case 'getStats':
        respond({ kind: 'stats', stats: await getStats() })
        return
      case 'resetStats':
        await chrome.storage.local.set({ stats: {} })
        respond({ kind: 'stats', stats: {} })
        return
      case 'classify': {
        // The hot path: after the first batch, no storage read and no
        // signature, only the message on to the engine.
        const settings = await getSettings()
        await syncCategories(settings)
        const ask = { kind: 'classify', posts: msg.posts, ...(msg.platform ? { platform: msg.platform } : {}) }
        let res = await toOffscreen<{ ok: boolean; results?: ClassifyResult[] }>(ask)
        if (!res) {
          // The engine document went away: once more, with a new one.
          await syncCategories(settings)
          res = await toOffscreen<{ ok: boolean; results?: ClassifyResult[] }>(ask)
        }
        respond({ kind: 'classified', results: res?.results ?? [] })
        return
      }
      case 'openOptions':
        await chrome.runtime.openOptionsPage()
        respond(undefined)
        return
      case 'preview': {
        await syncCategories(await getSettings())
        const res = await toOffscreen<{ ok: boolean; results?: ClassifyResult[] }>({
          kind: 'preview',
          posts: msg.posts,
          category: msg.category,
          ...(msg.platform ? { platform: msg.platform } : {})
        })
        respond({ kind: 'classified', results: res?.results ?? [] })
        return
      }
      default:
        respond(undefined)
    }
  })().catch(() => respond(undefined))
  return true
})
