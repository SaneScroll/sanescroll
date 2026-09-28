import { DEFAULT_SETTINGS, type Category, type Settings, type Stats } from '../shared/types.js'
import { ADAPTERS } from '../adapters/index.js'
import { precisionFor } from '../engine/calibrate.js'

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

let settings: Settings = structuredClone(DEFAULT_SETTINGS)
let stats: Stats = {}

/** Nothing here applies until Save, and a typed category is easy to lose by
 *  closing the tab. The status line says so rather than silently dropping it. */
function dirty(): void {
  const el = $('saved')
  el.textContent = 'Unsaved changes'
  el.dataset['dirty'] = '1'
}

/** The number alone says nothing about what will be hidden, so the label pairs
 *  a word with the hit rate the benchmark measured at that setting. */
function strictness(v: number): string {
  const word =
    v <= 20 ? 'exact matches only'
    : v <= 45 ? 'close matches'
    : v <= 70 ? 'balanced'
    : v <= 90 ? 'broad'
    : 'anything related'
  return `${word}, about ${Math.round(precisionFor(v) * 10)} in 10 hidden posts match`
}

/** Overrides are the only evidence the reader has that a slider is wrong:
 *  hiding a lot is fine, hiding a lot that gets shown again is not. */
function tally(cat: Category): string {
  const s = stats[cat.id]
  if (!s?.hidden) return 'nothing hidden yet'
  const shown = s.shown ? `, ${s.shown} shown anyway` : ''
  return `${s.hidden} hidden${shown}`
}

function newCategory(): Category {
  return { id: crypto.randomUUID(), text: '', enabled: true, sensitivity: 50, action: 'collapse' }
}

function renderCategories(): void {
  const host = $('cats')
  host.textContent = ''
  for (const cat of settings.categories) {
    const row = document.createElement('div')
    row.className = 'cat'

    const text = document.createElement('input')
    text.type = 'text'
    text.value = cat.text
    text.placeholder = 'e.g. crypto hype'
    text.setAttribute('aria-label', 'Category')
    text.addEventListener('input', () => { cat.text = text.value; dirty() })

    const wrap = document.createElement('label')
    wrap.className = 'slider'
    const range = document.createElement('input')
    range.type = 'range'
    range.min = '0'
    range.max = '100'
    range.value = String(cat.sensitivity)
    range.setAttribute('aria-label', 'Sensitivity')
    const out = document.createElement('span')
    out.className = 'sens'
    out.textContent = strictness(cat.sensitivity)
    range.addEventListener('input', () => {
      cat.sensitivity = Number(range.value)
      out.textContent = strictness(cat.sensitivity)
      dirty()
    })
    wrap.append(range, out)

    const action = document.createElement('select')
    action.setAttribute('aria-label', 'How to hide')
    for (const [value, label] of [['collapse', 'Collapse'], ['blur', 'Blur']] as const) {
      const opt = document.createElement('option')
      opt.value = value
      opt.textContent = label
      opt.selected = cat.action === value
      action.append(opt)
    }
    action.addEventListener('change', () => {
      cat.action = action.value as Category['action']
      dirty()
    })

    const count = document.createElement('span')
    count.className = 'count'
    count.textContent = tally(cat)

    const del = document.createElement('button')
    del.type = 'button'
    del.textContent = 'Remove'
    del.addEventListener('click', () => {
      settings.categories = settings.categories.filter((c) => c.id !== cat.id)
      renderCategories()
      dirty()
    })

    const controls = document.createElement('div')
    controls.className = 'controls'
    controls.append(wrap, action, count, del)
    row.append(text, controls)
    host.append(row)
  }
}

function renderPlatforms(): void {
  const host = $('platforms')
  host.textContent = ''
  for (const a of ADAPTERS) {
    const label = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = settings.platforms[a.id] !== false
    box.addEventListener('change', () => { settings.platforms[a.id] = box.checked })
    label.append(box, document.createTextNode(a.label))
    host.append(label)
  }
}

async function save(): Promise<void> {
  settings.categories = settings.categories.filter((c) => c.text.trim())
  settings.hideFirst = ($('hideFirst') as HTMLInputElement).checked
  await chrome.runtime.sendMessage({ kind: 'setSettings', settings })
  const el = $('saved')
  delete el.dataset['dirty']
  el.textContent = 'Saved'
  setTimeout(() => { if (!el.dataset['dirty']) el.textContent = '' }, 1600)
  renderCategories()
}

async function init(): Promise<void> {
  const reply = await chrome.runtime.sendMessage({ kind: 'getSettings' })
  if (reply?.kind === 'settings') settings = reply.settings
  const counts = await chrome.runtime.sendMessage({ kind: 'getStats' })
  if (counts?.kind === 'stats') stats = counts.stats
  if (!settings.categories.length) settings.categories = [newCategory()]
  ;($('hideFirst') as HTMLInputElement).checked = settings.hideFirst
  renderCategories()
  renderPlatforms()
  $('add').addEventListener('click', () => {
    settings.categories.push(newCategory())
    renderCategories()
    $('cats').querySelector<HTMLInputElement>('.cat:last-of-type input[type="text"]')?.focus()
  })
  addEventListener('beforeunload', (e) => {
    if ($('saved').dataset['dirty']) e.preventDefault()
  })
  $('save').addEventListener('click', () => { void save() })
  $('reset').addEventListener('click', () => {
    void chrome.runtime.sendMessage({ kind: 'resetStats' }).then(() => {
      stats = {}
      renderCategories()
    })
  })
}

void init()
