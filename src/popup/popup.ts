import { DEFAULT_SETTINGS, type Settings, type Stats } from '../shared/types.js'
import { ADAPTERS } from '../adapters/index.js'
import { topicName } from '../engine/prompts.js'

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

const WORDS: Record<string, string> = {
  idle: 'not loaded yet',
  loading: 'loading model',
  ready: 'ready',
  error: 'model failed'
}

async function init(): Promise<void> {
  const reply = await chrome.runtime.sendMessage({ kind: 'getSettings' })
  const settings: Settings = reply?.kind === 'settings' ? reply.settings : structuredClone(DEFAULT_SETTINGS)
  const counts = await chrome.runtime.sendMessage({ kind: 'getStats' })
  const stats: Stats = counts?.kind === 'stats' ? counts.stats : {}

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const adapter = tab?.url ? ADAPTERS.find((a) => a.matches(new URL(tab.url!))) : undefined
  // Without this the popup on an unsupported site is a blank panel that looks
  // broken rather than out of scope.
  if (!adapter) {
    const el = $('elsewhere')
    el.hidden = false
    el.textContent = `Sift does not filter this site. It works on ${ADAPTERS.map((a) => a.label).join(', ')}.`
  }
  if (adapter) {
    $('site').hidden = false
    $('hereLabel').textContent = `Filtering on ${adapter.label}`
    const box = $<HTMLInputElement>('here')
    box.checked = settings.platforms[adapter.id] !== false
    box.addEventListener('change', () => {
      settings.platforms[adapter.id] = box.checked
      void chrome.runtime.sendMessage({ kind: 'setSettings', settings })
    })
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
    if (!c.enabled) name.style.opacity = '0.5'
    const n = document.createElement('span')
    n.className = 'n'
    const s = stats[c.id]
    n.textContent = !c.enabled ? 'off' : s?.hidden ? `${s.hidden} hidden` : '—'
    li.append(name, n)
    list.append(li)
  }

  $('open').addEventListener('click', () => { chrome.runtime.openOptionsPage() })

  // Asked last: it is the only call that may have to spin up the offscreen
  // document, and nothing above it should wait on that.
  const status = await chrome.runtime.sendMessage({ kind: 'engineStatus' })
  const state = status?.kind === 'status' ? status.state : 'idle'
  const el = $('state')
  el.dataset['state'] = state
  el.textContent = WORDS[state] ?? state
}

void init()
