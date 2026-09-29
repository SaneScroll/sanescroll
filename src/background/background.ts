import { DEFAULT_SETTINGS, type Settings, type ClassifyResult, type Stats, type Feedback } from '../shared/types.js'
import { KEEP } from '../engine/learn.js'
import { topicName } from '../engine/prompts.js'
import type { ToBackground } from '../shared/messages.js'

const OFFSCREEN_PATH = 'offscreen.html'
let creating: Promise<void> | null = null

/** Idempotent: the worker may be restarted at any time while the document
 *  already exists, and createDocument throws on a duplicate. */
async function ensureOffscreen(): Promise<void> {
  const existing = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType]
  })
  if (existing.length) return
  if (creating) { await creating; return }
  creating = chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: ['WORKERS' as chrome.offscreen.Reason],
      justification: 'Runs the local classification model; the service worker is terminated on idle.'
    })
    .finally(() => { creating = null })
  await creating
}

async function getSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get('settings')
  return { ...DEFAULT_SETTINGS, ...(got['settings'] as Partial<Settings> | undefined) }
}

async function toOffscreen<T>(msg: object): Promise<T | null> {
  await ensureOffscreen()
  try {
    return (await chrome.runtime.sendMessage({ target: 'offscreen', ...msg })) as T
  } catch {
    return null
  }
}

let categoriesPushed = ''

async function getFeedback(): Promise<Feedback> {
  const got = await chrome.storage.local.get('feedback')
  return (got['feedback'] as Feedback | undefined) ?? {}
}

async function syncCategories(settings: Settings): Promise<void> {
  const active = settings.categories.filter((c) => c.enabled && c.text.trim())
  const all = await getFeedback()
  const feedback: Feedback = {}
  for (const c of active) if (all[c.id]?.topic === c.text) feedback[c.id] = all[c.id]!
  const sig = JSON.stringify([active.map((c) => [c.id, c.text, c.sensitivity]), feedback])
  if (sig === categoriesPushed) return
  const res = await toOffscreen<{ ok: boolean }>({ kind: 'setCategories', categories: active, feedback })
  if (res?.ok) categoriesPushed = sig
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

const MENU = 'sift-like'

async function syncMenus(settings: Settings): Promise<void> {
  await chrome.contextMenus.removeAll()
  const cats = settings.categories.filter((c) => c.enabled && c.text.trim())
  if (!cats.length) return
  const base = {
    contexts: ['page', 'selection', 'link', 'image', 'video'] as chrome.contextMenus.ContextType[],
    documentUrlPatterns: chrome.runtime.getManifest().host_permissions ?? []
  }
  if (cats.length === 1) {
    chrome.contextMenus.create({ ...base, id: `${MENU}:${cats[0]!.id}`, title: `Hide posts like this (${topicName(cats[0]!.text)})` })
    return
  }
  chrome.contextMenus.create({ ...base, id: MENU, title: 'Hide posts like this' })
  for (const c of cats) chrome.contextMenus.create({ ...base, parentId: MENU, id: `${MENU}:${c.id}`, title: topicName(c.text) })
}

chrome.runtime.onInstalled.addListener(() => { void getSettings().then(syncMenus) })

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
        await syncCategories(msg.settings)
        await syncMenus(msg.settings)
        await broadcast({ kind: 'settings', settings: msg.settings })
        respond({ kind: 'settings', settings: msg.settings })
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
        const cat = settings.categories.find((c) => c.id === msg.categoryId)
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
        await chrome.storage.local.set({ feedback })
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
        await chrome.storage.local.set({ feedback })
        await syncCategories(await getSettings())
        await broadcast({ kind: 'rescore' })
        respond({ kind: 'feedback', feedback })
        return
      }
      case 'engineStatus': {
        const res = await toOffscreen<{ state?: string; detail?: string }>({ kind: 'status' })
        respond({ kind: 'status', state: res?.state ?? 'idle', detail: res?.detail ?? '' })
        return
      }
      case 'getStats':
        respond({ kind: 'stats', stats: await getStats() })
        return
      case 'resetStats':
        await chrome.storage.local.set({ stats: {} })
        respond({ kind: 'stats', stats: {} })
        return
      case 'classify': {
        const settings = await getSettings()
        await syncCategories(settings)
        const res = await toOffscreen<{ ok: boolean; results?: ClassifyResult[] }>({
          kind: 'classify',
          posts: msg.posts,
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
