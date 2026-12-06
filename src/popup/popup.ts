import { DEFAULT_SETTINGS, type Settings, type Stats } from '../shared/types.js'
import { listed, siteFor } from '../sites/index.js'
import type { PageSite } from '../shared/messages.js'
import { topicName } from '../engine/prompts.js'
import { hostOf, isLocalUrl } from '../shared/endpoint.js'
import { MODES, PAUSE_MS, modeOn } from '../shared/modes.js'
import type { ModeId } from '../shared/types.js'

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

const WORDS: Record<string, string> = {
  idle: 'not loaded yet',
  loading: 'loading model',
  ready: 'ready',
  error: 'model failed'
}

let settings: Settings = structuredClone(DEFAULT_SETTINGS)

function save(): void {
  void chrome.runtime.sendMessage({ kind: 'setSettings', settings })
}

/** The site's feed mode, one click each, as in the popover on the page. */
function modes(siteId: string): void {
  const box = $('modes')
  const draw = (): void => {
    const on = modeOn(settings, siteId)
    for (const b of box.children) b.setAttribute('aria-checked', String((b as HTMLElement).dataset['mode'] === on.id))
    $('blurb').textContent = on.blurb
  }
  for (const m of MODES) {
    const b = document.createElement('button')
    b.type = 'button'
    b.setAttribute('role', 'radio')
    b.dataset['mode'] = m.id
    b.textContent = m.label
    b.addEventListener('click', () => {
      const next = { ...settings.modes }
      const id: ModeId = m.id
      if (id === 'default') delete next[siteId]
      else next[siteId] = id === 'pause' ? { id, until: Date.now() + PAUSE_MS } : { id }
      settings = { ...settings, modes: next }
      save()
      draw()
    })
    box.append(b)
  }
  draw()
}

async function init(): Promise<void> {
  const reply = await chrome.runtime.sendMessage({ kind: 'getSettings' })
  if (reply?.kind === 'settings') settings = reply.settings
  const counts = await chrome.runtime.sendMessage({ kind: 'getStats' })
  const stats: Stats = counts?.kind === 'stats' ? counts.stats : {}

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const url = tab?.url ? new URL(tab.url) : null
  const site = url && siteFor(url)
  if (site) {
    $('site').hidden = false
    $('hereLabel').textContent = `Filtering on ${site.label}`
    const box = $<HTMLInputElement>('here')
    box.checked = settings.platforms[site.id] !== false
    box.addEventListener('change', () => {
      settings.platforms[site.id] = box.checked
      save()
      $('modeBox').hidden = !box.checked
    })
    modes(site.id)
    $('modeBox').hidden = !box.checked
  } else {
    await elsewhere(url, tab?.id)
  }

  const list = $('cats')
  const active = settings.categories.filter((c) => c.text.trim())
  $('empty').hidden = active.length > 0
  for (const c of active) {
    const li = document.createElement('li')
    const name = document.createElement('span')
    name.className = 'cat'
    name.textContent = topicName(c.text)
    name.title = c.text
    name.classList.toggle('off', !c.enabled)
    const n = document.createElement('span')
    n.className = 'n'
    const s = stats[c.id]
    n.textContent = !c.enabled ? 'off' : s?.hidden ? `${s.hidden} hidden` : '—'
    li.append(name, n)
    list.append(li)
  }

  $('open').addEventListener('click', () => { chrome.runtime.openOptionsPage() })

  const llm = settings.engine?.backend === 'llm'
  const base = settings.engine?.llm?.baseUrl ?? ''
  const remote = llm && !isLocalUrl(base)
  // Where posts go is the one thing a reader must be able to see at a glance.
  $('where').textContent = remote ? `Posts are sent to ${hostOf(base)}` : 'Judged on this device'

  // Asked last: it is the only call that may have to spin up the offscreen
  // document, and nothing above it should wait on that.
  const status = await chrome.runtime.sendMessage({ kind: 'engineStatus' })
  const state: string = status?.kind === 'status' ? status.state : 'idle'
  const el = $('state')
  el.dataset['state'] = state
  if (!llm) {
    el.textContent = WORDS[state] ?? state
  } else {
    el.textContent = settings.engine.llm.model || (remote ? hostOf(base) : 'local model')
    el.title = `${settings.engine.llm.model} at ${base}`
    if (remote) el.dataset['remote'] = ''
  }
  if (state === 'error' && status?.detail) {
    const p = $('problem')
    p.hidden = false
    p.textContent = status.detail
  }
}

/**
 * A page on a host CleanScroll does not ship for. CleanScroll can be turned on for the host
 * from here: Chrome asks the reader to let it read the site, and the page is
 * then read as whatever site it turns out to be (a Mastodon instance) or as a
 * feed of its own. Turning it off hands the permission back.
 */
async function elsewhere(url: URL | null, tabId: number | undefined): Promise<void> {
  const note = $('elsewhere')
  $('away').hidden = false
  note.hidden = false
  // Without this the popup on an unsupported site is a blank panel that looks
  // broken rather than out of scope.
  note.textContent = `CleanScroll does not filter this site. It works on ${listed().map((s) => s.label).join(', ')}.`
  if (!url || !/^https?:$/.test(url.protocol) || tabId === undefined) return
  const host = url.hostname.replace(/^www\./, '')
  const origins = [`*://${url.hostname}/*`]
  if (!(await chrome.permissions.contains({ origins }))) {
    const add = $<HTMLButtonElement>('add')
    add.hidden = false
    add.textContent = `Filter ${host} too`
    add.addEventListener('click', async () => {
      // The background worker starts CleanScroll in the tab once Chrome has asked.
      if (await chrome.permissions.request({ origins }).catch(() => false)) close()
    })
    return
  }
  const here: PageSite = (await chrome.tabs.sendMessage(tabId, { kind: 'which' }).catch(() => null)) ?? { kind: 'none' }
  note.textContent = here.kind === 'site' && here.id !== 'generic'
    ? `Read as ${here.label}.`
    : here.kind === 'site' ? 'CleanScroll reads the repeating posts on this page.' : 'Reload the page to start filtering it.'
  $('site').hidden = false
  $('hereLabel').textContent = `Filtering on ${host}`
  const box = $<HTMLInputElement>('here')
  box.checked = true
  box.addEventListener('change', async () => {
    if (box.checked) return
    await chrome.tabs.sendMessage(tabId, { kind: 'off' }).catch(() => {})
    await chrome.permissions.remove({ origins })
    close()
  })
}

void init()
