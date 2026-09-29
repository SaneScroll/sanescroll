import { DEFAULT_SETTINGS, type Category, type Feedback, type Settings, type Stats } from '../shared/types.js'
import { ADAPTERS } from '../adapters/index.js'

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
function strictness(v: number): string {
  return v <= 20 ? 'Strict: only clear matches'
    : v <= 45 ? 'Careful: few false alarms'
    : v <= 70 ? 'Balanced'
    : v <= 90 ? 'Broad: catches more, some misfires'
    : 'Aggressive: anything related'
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
    hint.textContent = 'Type this topic in English. Sift reads Chinese, Japanese and Korean topics poorly: on Japanese posts, “baseball” finds what “野球” misses.'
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
  for (const a of ADAPTERS) {
    const label = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = settings.platforms[a.id] !== false
    box.addEventListener('change', () => { settings.platforms[a.id] = box.checked; dirty() })
    label.append(box, document.createTextNode(a.label))
    host.append(label)
  }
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
  if (!settings.categories.length) settings.categories = [newCategory()]
  ;($('hideFirst') as HTMLInputElement).checked = settings.hideFirst
  renderCategories()
  renderPlatforms()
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
