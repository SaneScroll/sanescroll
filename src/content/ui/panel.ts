import { ACTIONS, type Action, type Category, type ModeId } from '../../shared/types.js'
import { MODES, PAUSE_MS, SPOILERS, labelOf } from '../../shared/modes.js'
import { strictness } from '../../shared/labels.js'
import { hostOf, isLocalUrl } from '../../shared/endpoint.js'
import { compile } from '../../engine/rules.js'
import { h, glyph, flash } from './dom.js'
import type { Entry, Page } from './page.js'

/** The popover CleanScroll's control opens: the site's feed mode, a filter written
 *  with a live preview on the page, the reader's filters, and what was
 *  filtered here. */
export interface Panel {
  el: HTMLElement
  /** Redraws what changed. Never rebuilds the field being typed in. */
  update(): void
  opened(focus: boolean): void
  closed(): void
}

/** The id a filter being written goes by until it is added. */
const DRAFT = 'draft'
/** How long typing must pause before the preview asks the engine. A language
 *  model is billed per request, so it waits longer. */
const SETTLE = { local: 350, llm: 800 }

export function makePanel(page: Page, close: () => void): Panel {
  const site = page.site
  const settings = () => page.settings()

  // Header
  const header = h('header', {},
    h('span', { class: 'title' }, glyph(), 'CleanScroll', h('span', { class: 'where' }, site.label)),
    h('button', { class: 'icon', type: 'button', 'aria-label': 'Close', onclick: close }, '✕'))

  // Feed mode
  const modeButtons = MODES.map((m) =>
    h('button', { type: 'button', role: 'radio', 'data-mode': m.id, onclick: () => setMode(m.id) }, m.label))
  const blurb = h('p', { class: 'blurb' })
  const modeExtra = h('div', { class: 'extra' })
  const modes = h('section', { 'aria-label': 'Feed mode' },
    h('div', { class: 'modes', role: 'radiogroup', 'aria-label': `Feed mode on ${site.label}` }, ...modeButtons),
    blurb, modeExtra)

  // Composer
  const q = h('input', {
    class: 'q', type: 'text', placeholder: 'crypto, celebrity gossip, @someone…',
    'aria-label': 'Hide posts about', autocomplete: 'off', spellcheck: 'false'
  })
  const addButton = h('button', { class: 'primary', type: 'button', disabled: true, onclick: () => add() }, 'Add')
  const range = h('input', { type: 'range', min: 0, max: 100, step: 5, value: 50, 'aria-label': 'Strictness' })
  const actionSelect = h('select', { 'aria-label': 'How to hide' },
    ...ACTIONS.map((a) => h('option', { value: a.id }, a.label)))
  const strict = h('span', { class: 'strict' }, strictness(50))
  const status = h('p', { class: 'status', 'aria-live': 'polite' })
  const composer = h('section', {},
    h('label', { class: 'label' }, 'Hide posts about'),
    h('div', { class: 'row' }, q, addButton),
    h('div', { class: 'row controls' }, range, actionSelect),
    strict, status)

  // The reader's filters
  const filterList = h('ul', { class: 'filters' })
  const filters = h('section', {}, h('h3', {}, 'Your filters'), filterList)

  // What was filtered here
  const auditCount = h('span', { class: 'n' })
  const auditList = h('ul', { class: 'audit' })
  const audit = h('details', {}, h('summary', {}, h('span', {}, 'Filtered on this page'), auditCount), auditList)
  const auditSection = h('section', {}, audit)

  // Footer
  const engine = h('span', { class: 'engine' })
  const footer = h('footer', {}, engine,
    h('button', { type: 'button', class: 'link', onclick: () => page.openOptions() }, 'All settings'))

  const el = h('div', { class: 'panel', role: 'dialog', 'aria-label': `CleanScroll on ${site.label}`, hidden: true },
    header, modes, composer, filters, auditSection, footer)

  // ---------------------------------------------------------------- modes

  function setMode(id: ModeId): void {
    const s = settings()
    if (!s) return
    const next = { ...s.modes }
    if (id === 'default') delete next[site.id]
    else next[site.id] = id === 'pause' ? { id, until: Date.now() + PAUSE_MS } : { id }
    page.save({ ...s, modes: next })
  }

  let drawnMode: string | null = null

  function drawMode(list: Entry[]): void {
    const mode = page.mode()
    const s = settings()
    if (!mode || !s) return
    for (const b of modeButtons) b.setAttribute('aria-checked', String(b.dataset['mode'] === mode.id))
    const removed = list.filter((e) => !page.isOwn(e.categoryId)).length
    blurb.textContent = mode.blurb + (removed ? ` ${removed} here so far.` : '')
    const until = s.modes?.[site.id]?.until
    const shape = `${mode.id}:${until ?? ''}`
    if (shape === drawnMode) return
    drawnMode = shape
    if (mode.id === 'spoilers') {
      const input = h('input', { type: 'text', value: s.spoilers, placeholder: SPOILERS, 'aria-label': 'What counts as a spoiler' })
      input.addEventListener('change', () => {
        const now = settings()
        if (now) page.save({ ...now, spoilers: input.value.trim() })
      })
      modeExtra.replaceChildren(h('label', { class: 'label' }, 'Shield me from'), input)
    } else if (mode.id === 'pause' && until) {
      const time = new Date(until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      modeExtra.replaceChildren(h('p', { class: 'note' }, `Paused until ${time}. `,
        h('button', { type: 'button', class: 'link', onclick: () => setMode('default') }, 'Resume now')))
    } else {
      modeExtra.replaceChildren()
    }
  }

  // ---------------------------------------------------------------- composer

  let timer: ReturnType<typeof setTimeout> | undefined

  function draft(): Category | null {
    const text = q.value.trim()
    if (!text) return null
    return { id: DRAFT, text, enabled: true, sensitivity: Number(range.value), action: actionSelect.value as Action }
  }

  function say(text: string, hit = false): void {
    status.textContent = text
    status.classList.toggle('hit', hit)
  }

  function settle(): number {
    return settings()?.engine.backend === 'llm' ? SETTLE.llm : SETTLE.local
  }

  function schedule(delay: number): void {
    clearTimeout(timer)
    const d = draft()
    addButton.disabled = !d
    if (!d) {
      say('')
      void page.preview(null)
      return
    }
    timer = setTimeout(() => { void run() }, delay)
  }

  async function run(): Promise<void> {
    const d = draft()
    if (!d) return
    const rule = compile(d.text)
    if (!rule) say('Checking the posts here…')
    const r = await page.preview(d)
    if (!r) return
    const exact = rule?.exclusive ? ' Exact match, no AI involved.' : ''
    if (!r.answered) say('CleanScroll could not check these posts just now. You can still add it.')
    else if (r.hits) say(`Would hide ${r.hits} of the ${r.of} posts here.${exact}`, true)
    else say(`Nothing among the ${r.of} posts here matches yet.${exact}`)
  }

  function add(): void {
    const d = draft()
    if (!d) return
    clearTimeout(timer)
    page.add({ ...d, id: crypto.randomUUID() })
    q.value = ''
    addButton.disabled = true
    say(`Added “${labelOf(d)}”.`, true)
  }

  q.addEventListener('input', () => schedule(settle()))
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') add()
    // Escape empties the field first, and closes the popover once it is empty.
    if (e.key === 'Escape' && q.value) {
      e.stopPropagation()
      q.value = ''
      schedule(0)
    }
  })
  range.addEventListener('input', () => {
    strict.textContent = strictness(Number(range.value))
    schedule(settle())
  })
  actionSelect.addEventListener('change', () => schedule(0))

  // ---------------------------------------------------------------- lists

  let drawnFilters = ''
  let drawnAudit = ''

  function drawFilters(list: Entry[]): void {
    const s = settings()
    if (!s) return
    const counts = new Map<string, number>()
    for (const e of list) counts.set(e.categoryId, (counts.get(e.categoryId) ?? 0) + 1)
    const shape = JSON.stringify(s.categories.map((c) => [c.id, c.text, c.enabled, counts.get(c.id) ?? 0]))
    if (shape === drawnFilters) return
    drawnFilters = shape
    if (!s.categories.length) {
      filterList.replaceChildren(h('li', { class: 'empty' }, 'None yet. Write one above and watch the page.'))
      return
    }
    filterList.replaceChildren(...s.categories.map((c) => {
      const box = h('input', { type: 'checkbox', checked: c.enabled })
      box.addEventListener('change', () => {
        const now = settings()
        if (now) page.save({ ...now, categories: now.categories.map((x) => (x.id === c.id ? { ...x, enabled: box.checked } : x)) })
      })
      const n = counts.get(c.id) ?? 0
      return h('li', {},
        h('label', {}, box, h('span', { class: 'name', title: c.text }, labelOf(c))),
        h('span', { class: 'n' }, c.enabled ? (n ? `${n} here` : '') : 'off'))
    }))
  }

  function go(e: Entry): void {
    if (e.action === 'vanish' && !e.revealed) page.reveal(e.key, true)
    requestAnimationFrame(() => {
      const node = page.locate(e.key)
      if (node) flash(site.target?.(node) ?? node)
    })
  }

  function drawAudit(list: Entry[]): void {
    auditCount.textContent = String(list.length)
    const shape = JSON.stringify(list.map((e) => [e.key, e.categoryId, e.revealed, e.present]))
    if (shape === drawnAudit) return
    drawnAudit = shape
    if (!list.length) {
      auditList.replaceChildren(h('li', { class: 'empty' }, 'Nothing filtered here yet.'))
      return
    }
    auditList.replaceChildren(...list.map((e) =>
      h('li', { class: 'entry', 'data-gone': !e.present },
        h('button', { type: 'button', class: 'go', disabled: !e.present, title: e.present ? 'Go to this post' : 'No longer on the page', onclick: () => go(e) },
          h('span', { class: 'chip' }, e.label),
          e.author ? h('span', { class: 'who' }, e.author) : null,
          h('span', { class: 'snip' }, e.snippet || 'A post with no text')),
        h('div', { class: 'acts' },
          h('button', { type: 'button', onclick: () => page.reveal(e.key, !e.revealed) }, e.revealed ? 'Hide again' : 'Show'),
          h('button', { type: 'button', onclick: () => page.wrong(e.key) }, `Not about ${e.label}`)))))
  }

  function drawEngine(): void {
    const e = settings()?.engine
    if (!e) return
    engine.textContent = e.backend === 'local' || isLocalUrl(e.llm.baseUrl)
      ? 'Judged on this device'
      : `Posts are sent to ${hostOf(e.llm.baseUrl)}`
  }

  return {
    el,
    update() {
      if (el.hidden) return
      const list = page.entries()
      drawMode(list)
      drawFilters(list)
      drawAudit(list)
      drawEngine()
    },
    opened(focus) {
      drawnMode = drawnFilters = drawnAudit = ''
      this.update()
      if (focus) q.focus()
      // A filter left in the field is previewed again.
      if (q.value.trim()) schedule(0)
    },
    closed() {
      clearTimeout(timer)
      void page.preview(null)
    }
  }
}
