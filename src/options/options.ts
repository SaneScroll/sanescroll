import { ACTIONS, DEFAULT_SETTINGS, type Category, type EngineSettings, type Feedback, type Settings, type Stats } from '../shared/types.js'
import { strictness } from '../shared/labels.js'
import { SITES } from '../sites/index.js'
import { hostOf, isLocalUrl } from '../shared/endpoint.js'

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

let settings: Settings = structuredClone(DEFAULT_SETTINGS)
let stats: Stats = {}
let feedback: Feedback = {}

let timer: ReturnType<typeof setTimeout> | undefined

/** Every edit saves itself shortly after the last keystroke or drag, so a
 *  slider being dragged sends one write, not one per step. */
function dirty(): void {
  const el = $('saved')
  el.textContent = 'Saving…'
  el.dataset['dirty'] = '1'
  clearTimeout(timer)
  timer = setTimeout(() => { void save() }, 400)
}

/** Words, not a hit rate: the same position measures 0.41 precision on
 *  YouTube and 0.76 on X, so any single number would mislead. */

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

/** A CJK topic scores Japanese posts below chance (AUC 0.30 for 野球) where the
 *  English word scores 0.93: gte-small's vocabulary barely covers the script. */
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/

/** Chosen by mean bench F1 over five slider positions. Padding a clear topic
 *  like politics with related words lowers its score, so those stay one phrase. */
const PRESETS: readonly (readonly [string, string])[] = [
  ['Politics', 'politics'],
  ['Crypto', 'cryptocurrency, bitcoin, ethereum, blockchain, tokens'],
  ['AI', 'AI, ChatGPT, LLMs, chatbots, generative AI'],
  ['Ukraine war', 'Ukraine war, Russia, Putin, Zelensky, Kyiv'],
  ['TV spoilers', 'TV show spoilers'],
  ['Sports scores', 'match results and scores'],
  ['Self-promotion', 'self-promotion, my newsletter, my channel, follow me, buy my book'],
  ['Sad news', 'sad news, deaths, disasters, grief, obituaries'],
]

function renderPresets(): void {
  const host = $('presets')
  host.textContent = ''
  const taken = new Set(settings.categories.map((c) => c.text.trim().toLowerCase()))
  for (const [label, text] of PRESETS) {
    if (taken.has(text.toLowerCase())) continue
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'chip'
    b.textContent = label
    b.title = text
    b.addEventListener('click', () => {
      const last = settings.categories.at(-1)
      if (last && !last.text.trim()) last.text = text
      else settings.categories.push({ ...newCategory(), text })
      renderCategories()
      dirty()
    })
    host.append(b)
  }
  host.parentElement!.hidden = !host.childElementCount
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
    text.placeholder = 'e.g. crypto, bitcoin, NFTs'
    text.setAttribute('aria-label', 'Category')
    const hint = document.createElement('p')
    hint.className = 'hint'
    hint.textContent = 'Type this topic in English. CleanScroll reads Chinese, Japanese and Korean topics poorly: on Japanese posts, “baseball” finds what “野球” misses.'
    hint.hidden = !CJK.test(cat.text)
    text.addEventListener('input', () => { cat.text = text.value; hint.hidden = !CJK.test(cat.text); renderPresets(); dirty() })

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

    // How to hide: one pill each, like the site's own segmented controls.
    const action = document.createElement('div')
    action.className = 'seg'
    action.setAttribute('role', 'radiogroup')
    action.setAttribute('aria-label', 'How to hide')
    for (const { id: value, label } of ACTIONS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-checked', String(cat.action === value))
      b.textContent = label
      b.addEventListener('click', () => {
        cat.action = value
        for (const x of action.children) x.setAttribute('aria-checked', String(x === b))
        dirty()
      })
      action.append(b)
    }

    const count = document.createElement('span')
    count.className = 'count'
    count.textContent = tally(cat)

    const del = document.createElement('button')
    del.type = 'button'
    del.className = 'del'
    del.textContent = '✕'
    del.title = 'Delete this filter'
    del.setAttribute('aria-label', 'Delete this filter')
    del.addEventListener('click', () => {
      settings.categories = settings.categories.filter((c) => c.id !== cat.id)
      renderCategories()
      dirty()
    })

    const top = document.createElement('div')
    top.className = 'top'
    top.append(text, del)
    const controls = document.createElement('div')
    controls.className = 'controls'
    controls.append(wrap, action)
    const foot = document.createElement('div')
    foot.className = 'foot'
    foot.append(count)
    const f = feedback[cat.id]
    const n = f?.topic === cat.text ? f.pos.length + f.neg.length : 0
    if (n) {
      const learned = document.createElement('span')
      learned.className = 'count learned'
      learned.textContent = `${n} correction${n === 1 ? '' : 's'} learned`
      const forget = document.createElement('button')
      forget.type = 'button'
      forget.className = 'link'
      forget.textContent = 'Forget'
      forget.addEventListener('click', () => {
        void chrome.runtime.sendMessage({ kind: 'forget', categoryId: cat.id }).then((r) => {
          if (r?.kind === 'feedback') feedback = r.feedback
          renderCategories()
        })
      })
      foot.append(learned, forget)
    }
    row.append(top, hint, controls, foot)
    host.append(row)
  }
  renderPresets()
}

function renderPlatforms(): void {
  const host = $('platforms')
  host.textContent = ''
  for (const s of SITES) {
    const label = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = settings.platforms[s.id] !== false
    box.addEventListener('change', () => { settings.platforms[s.id] = box.checked; dirty() })
    label.append(box, document.createTextNode(s.label))
    host.append(label)
  }
}

/** Hosts the reader turned CleanScroll on for from the popup, each with a way to
 *  hand the permission back. */
async function renderAdded(): Promise<void> {
  const listed = new Set((chrome.runtime.getManifest().content_scripts ?? []).flatMap((c) => c.matches ?? []))
  const { origins = [] } = await chrome.permissions.getAll()
  const added = origins.filter((o) => !listed.has(o))
  const host = $('added')
  host.textContent = ''
  for (const origin of added) {
    const li = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = origin === '*://*/*' || origin === '<all_urls>' ? 'Every site' : origin.replace(/^\*:\/\/|\/\*$/g, '')
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'link'
    remove.textContent = 'Remove'
    remove.setAttribute('aria-label', `Stop filtering ${name.textContent}`)
    remove.addEventListener('click', () => { void chrome.permissions.remove({ origins: [origin] }) })
    li.append(name, remove)
    host.append(li)
  }
}

/** What the model field suggests for each preset server. */
const PLACEHOLDER: Record<string, string> = {
  'https://openrouter.ai/api/v1': 'e.g. google/gemma-3-12b-it',
  'http://localhost:11434/v1': 'e.g. qwen3:4b',
  'http://localhost:1234/v1': 'The model loaded in LM Studio'
}

let hasKey = false
/** The reader picked "Other" and is typing an address. */
let customUrl = false

function showState(text: string, ok: boolean | null): void {
  const el = $('engineState')
  el.textContent = text
  if (ok === null) delete el.dataset['ok']
  else el.dataset['ok'] = ok ? '1' : '0'
}

function renderEngine(): void {
  const e = settings.engine
  const url = e.llm.baseUrl
  const host = hostOf(url)
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="backend"]')) r.checked = r.value === e.backend
  $('llm').hidden = e.backend !== 'llm'

  const preset = $<HTMLSelectElement>('preset')
  const known = [...preset.options].some((o) => o.value && o.value === url)
  preset.value = known && !customUrl ? url : ''
  $('urlRow').hidden = known && !customUrl
  $<HTMLInputElement>('baseUrl').value = url
  const model = $<HTMLInputElement>('model')
  model.value = e.llm.model
  model.placeholder = PLACEHOLDER[url] ?? 'Model name'

  const local = isLocalUrl(url)
  $('keyRow').hidden = local
  $<HTMLInputElement>('apiKey').placeholder = hasKey
    ? 'Saved. Type a new key to replace it.'
    : host === 'openrouter.ai' ? 'From openrouter.ai/keys' : 'If the server needs one'
  $('clearKey').hidden = !hasKey

  const where = $('where')
  if (local) {
    delete where.dataset['remote']
    where.textContent = `Posts stay on this machine: ${host} is a server running on this computer.`
  } else {
    where.dataset['remote'] = '1'
    where.textContent = `The posts you scroll past (their text, author and links) and your categories are sent to ${host || 'this server'} to be judged.`
      + (host === 'openrouter.ai' ? ' CleanScroll asks OpenRouter to use only providers that neither keep nor train on them.' : '')
  }

  const remote = e.backend === 'llm' && !local
  $('lede').textContent = remote
    ? `Type what you don't want to see. Posts are sent to ${host} to be judged; nothing else leaves this machine.`
    : `Type what you don't want to see. Nothing you type, and nothing you read, leaves this machine.`
  for (const el of document.querySelectorAll<HTMLElement>('[data-engine]')) el.hidden = el.dataset['engine'] !== e.backend
}

/** Access to the server's host lets requests skip CORS, which LM Studio and
 *  some Ollama setups do not answer. Chrome only asks inside a click or
 *  change, so this runs from those handlers, before anything slow. */
async function reach(): Promise<boolean> {
  const url = settings.engine.llm.baseUrl
  let pattern: string
  try {
    const u = new URL(url)
    pattern = `${u.protocol}//${u.hostname}/*`
  } catch {
    return false
  }
  const ok = await chrome.permissions.request({ origins: [pattern] }).catch(() => false)
  if (!ok) showState(`CleanScroll needs your permission to reach ${hostOf(url)}.`, false)
  void loadModels()
  return ok
}

let modelsFor = ''

interface ListedModel {
  id: string
  pricing?: { prompt?: string; completion?: string }
  supported_parameters?: string[]
}

/** Fills the model field's suggestions from the server's own list. OpenRouter
 *  lists hundreds, so those that take a JSON schema and cost least come first,
 *  each with its price. */
async function loadModels(): Promise<void> {
  const base = settings.engine.llm.baseUrl.replace(/\/+$/, '')
  if (!base || base === modelsFor) return
  modelsFor = base
  const list = $('models')
  list.textContent = ''
  try {
    const res = await fetch(`${base}/models`, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) throw new Error(String(res.status))
    const data = (await res.json()) as { data?: ListedModel[] }
    const price = (m: ListedModel) => Number(m.pricing?.prompt ?? 0) + Number(m.pricing?.completion ?? 0) / 4
    const strict = (m: ListedModel) => (m.supported_parameters?.includes('structured_outputs') ? 0 : 1)
    const models = (data.data ?? []).filter((m) => typeof m?.id === 'string')
    models.sort((a, b) => strict(a) - strict(b) || price(a) - price(b) || a.id.localeCompare(b.id))
    for (const m of models) {
      const o = document.createElement('option')
      o.value = m.id
      if (m.pricing) {
        const per = (s: string | undefined) => `$${(Number(s ?? 0) * 1e6).toFixed(2)}`
        o.label = Number(m.pricing.prompt) === 0 ? 'free' : `${per(m.pricing.prompt)} in, ${per(m.pricing.completion)} out per million tokens`
      }
      list.append(o)
    }
  } catch {
    modelsFor = ''
  }
}

function wireEngine(): void {
  const engine = (): EngineSettings => settings.engine
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="backend"]')) {
    r.addEventListener('change', () => {
      engine().backend = r.value as EngineSettings['backend']
      showState('', null)
      if (r.value === 'llm') void reach()
      renderEngine()
      dirty()
    })
  }
  const preset = $<HTMLSelectElement>('preset')
  preset.addEventListener('change', () => {
    showState('', null)
    customUrl = !preset.value
    if (customUrl) {
      renderEngine()
      $('baseUrl').focus()
      return
    }
    engine().llm.baseUrl = preset.value
    void reach()
    renderEngine()
    dirty()
  })
  const baseUrl = $<HTMLInputElement>('baseUrl')
  baseUrl.addEventListener('change', () => {
    const v = baseUrl.value.trim().replace(/\/+$/, '')
    if (!v) return
    engine().llm.baseUrl = /^https?:\/\//i.test(v) ? v : `https://${v}`
    showState('', null)
    void reach()
    renderEngine()
    dirty()
  })
  const model = $<HTMLInputElement>('model')
  model.addEventListener('input', () => { engine().llm.model = model.value.trim(); showState('', null); dirty() })
  model.addEventListener('focus', () => { void loadModels() })
  const key = $<HTMLInputElement>('apiKey')
  key.addEventListener('change', async () => {
    const value = key.value.trim()
    if (!value) return
    key.value = ''
    const r = await chrome.runtime.sendMessage({ kind: 'setKey', key: value })
    hasKey = r?.kind === 'key' && r.present
    renderEngine()
    showState(hasKey ? 'Key saved.' : 'The key was not saved.', hasKey)
  })
  $('clearKey').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ kind: 'setKey', key: '' })
    hasKey = false
    renderEngine()
    showState('Key removed.', null)
  })
  $('check').addEventListener('click', async () => {
    const button = $<HTMLButtonElement>('check')
    button.disabled = true
    showState('Checking…', null)
    await reach()
    await save()
    const r = await chrome.runtime.sendMessage({ kind: 'checkEngine' })
    button.disabled = false
    if (r?.kind !== 'checked') return showState('CleanScroll’s engine did not answer.', false)
    showState(r.ok ? `Working. ${hostOf(engine().llm.baseUrl)} answered in ${(r.ms / 1000).toFixed(1)} s.` : r.detail, r.ok)
  })
}

/** Blank rows stay on screen, since one may be mid-typing, but never reach
 *  the filter. */
async function save(): Promise<void> {
  clearTimeout(timer)
  settings.hideFirst = ($('hideFirst') as HTMLInputElement).checked
  const out = { ...settings, categories: settings.categories.filter((c) => c.text.trim()) }
  await chrome.runtime.sendMessage({ kind: 'setSettings', settings: out })
  const el = $('saved')
  delete el.dataset['dirty']
  el.textContent = 'Saved'
  setTimeout(() => { if (!el.dataset['dirty']) el.textContent = '' }, 1600)
}

async function init(): Promise<void> {
  const reply = await chrome.runtime.sendMessage({ kind: 'getSettings' })
  if (reply?.kind === 'settings') settings = reply.settings
  const counts = await chrome.runtime.sendMessage({ kind: 'getStats' })
  if (counts?.kind === 'stats') stats = counts.stats
  const fb = await chrome.runtime.sendMessage({ kind: 'getFeedback' })
  if (fb?.kind === 'feedback') feedback = fb.feedback
  const key = await chrome.runtime.sendMessage({ kind: 'hasKey' })
  hasKey = key?.kind === 'key' && key.present
  settings.engine ??= structuredClone(DEFAULT_SETTINGS.engine)
  if (!settings.categories.length) settings.categories = [newCategory()]
  ;($('hideFirst') as HTMLInputElement).checked = settings.hideFirst
  renderCategories()
  renderPlatforms()
  void renderAdded()
  chrome.permissions.onAdded.addListener(() => { void renderAdded() })
  chrome.permissions.onRemoved.addListener(() => { void renderAdded() })
  renderEngine()
  wireEngine()
  // The popup's per-site switch writes settings too; without this, the next
  // save here would put back what it changed.
  chrome.storage.onChanged.addListener((changes, area) => {
    const next = changes['settings']?.newValue as Settings | undefined
    if (area !== 'local' || !next || $('saved').dataset['dirty']) return
    if (JSON.stringify(next.platforms) === JSON.stringify(settings.platforms)) return
    settings.platforms = { ...next.platforms }
    renderPlatforms()
  })
  $('add').addEventListener('click', () => {
    settings.categories.push(newCategory())
    renderCategories()
    $('cats').querySelector<HTMLInputElement>('.cat:last-of-type input[type="text"]')?.focus()
  })
  $('hideFirst').addEventListener('change', dirty)
  // A close inside the debounce window would drop the last edit.
  addEventListener('pagehide', () => { if ($('saved').dataset['dirty']) void save() })
  $('reset').addEventListener('click', () => {
    void chrome.runtime.sendMessage({ kind: 'resetStats' }).then(() => {
      stats = {}
      renderCategories()
    })
  })
}

void init()
