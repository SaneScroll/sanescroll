import { DEFAULT_SETTINGS, type Settings, type ClassifyResult, type Stats } from '../shared/types.js'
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

async function syncCategories(settings: Settings): Promise<void> {
  const active = settings.categories.filter((c) => c.enabled && c.text.trim())
  const sig = JSON.stringify(active.map((c) => [c.id, c.text, c.sensitivity]))
  if (sig === categoriesPushed) return
  const res = await toOffscreen<{ ok: boolean }>({ kind: 'setCategories', categories: active })
  if (res?.ok) categoriesPushed = sig
}

async function getStats(): Promise<Stats> {
  const got = await chrome.storage.local.get('stats')
  return (got['stats'] as Stats | undefined) ?? {}
}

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
        const tabs = await chrome.tabs.query({})
        for (const t of tabs) {
          if (t.id === undefined) continue
          chrome.tabs.sendMessage(t.id, { kind: 'settings', settings: msg.settings }).catch(() => {})
        }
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
