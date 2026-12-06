import { ownClicks, setText, TOGGLE_ATTR, WRONG_ATTR, BY } from '../kit/index.js'
import type { Site, Presenter, Hidden, Handlers } from '../kit/index.js'

/** hn.js handles togg clicks on document and, when logged in, saves the
 *  collapse to the account. Ours must never reach it. */
export function start(): void {
  window.addEventListener(
    'click',
    (e) => {
      const row = (e.target as Element | null)?.closest?.('a.togg')?.closest('tr.cleanscroll-coll')
      if (!row) return
      e.stopImmediatePropagation()
      e.preventDefault()
      toggles.get(row)?.()
    },
    true
  )
}

const toggles = new WeakMap<Element, () => void>()
const wrongs = new WeakMap<Element, () => void>()

function link(text: string, onClick: () => void, mark?: string): HTMLAnchorElement {
  const a = document.createElement('a')
  a.href = '#'
  a.textContent = text
  ownClicks(a, onClick, mark)
  return a
}

/** Hidden: a subtext-styled line in place of the title, rank kept so the
 *  numbering still reads. Shown: a "re-hide" link in the story's subline. */
function story(row: Element, h: Hidden, on: Handlers, rows: Element[]): void {
  const hidden = !h.revealed
  let cell = row.querySelector(':scope > .cleanscroll-hn-cell')
  if (!cell) {
    cell = document.createElement('td')
    cell.className = 'cleanscroll-hn-cell'
    const line = document.createElement('span')
    line.className = 'cleanscroll-hn-line'
    line.title = BY
    const from = document.createElement('span')
    from.className = 'cleanscroll-hn-from'
    const cat = document.createElement('span')
    cat.className = 'cleanscroll-hn-cat'
    const c = cell
    line.append(from, 'filtered: ', cat, ' · ', link('show', () => toggles.get(c)?.()))
    cell.append(line)
    row.append(cell)
  }
  toggles.set(cell, on.toggle)
  wrongs.set(cell, on.wrong)
  // The domain stays, as HN prints it beside a title: a github.com link
  // reads differently from a blog's.
  const domain = h.from?.domain?.replace(/^www\./, '')
  setText(cell.querySelector('.cleanscroll-hn-from'), domain ? `(${domain}) · ` : '')
  setText(cell.querySelector('.cleanscroll-hn-cat'), h.label)
  row.classList.toggle('cleanscroll-hn-story', hidden)
  for (const r of rows) if (!r.classList.contains('spacer')) r.classList.toggle('cleanscroll-gone', hidden)
  const sub = rows.map((r) => r.querySelector('.subline, .subtext')).find(Boolean)
  let again = sub?.querySelector(':scope > .cleanscroll-hn-again')
  if (sub && !hidden && !again) {
    again = document.createElement('span')
    again.className = 'cleanscroll-hn-again'
    const c = cell
    again.append(' | ', link('re-hide', () => toggles.get(c)?.()), ' | ', link('', () => wrongs.get(c)?.(), WRONG_ATTR))
    sub.append(again)
  }
  again?.setAttribute('title', `${BY}: ${h.label}`)
  setText(again?.querySelector(`[${WRONG_ATTR}]`) ?? null, `not about ${h.label}`)
  if (hidden) again?.remove()
}

const indent = (row: Element): number => Number(row.querySelector('td.ind')?.getAttribute('indent') ?? 0)

function kids(row: Element): Element[] {
  const own = indent(row)
  const out: Element[] = []
  for (let el = row.nextElementSibling; el?.classList.contains('comtr'); el = el.nextElementSibling) {
    if (indent(el) <= own) break
    out.push(el)
  }
  return out
}

/** A kid can sit under several hidden ancestors; it shows only once all of
 *  them have let go. */
function own(kid: Element, id: string, on: boolean): void {
  const set = new Set((kid.getAttribute('data-cleanscroll-kid') ?? '').split(' ').filter(Boolean))
  if (on) set.add(id)
  else set.delete(id)
  if (set.size) kid.setAttribute('data-cleanscroll-kid', [...set].join(' '))
  else kid.removeAttribute('data-cleanscroll-kid')
}

/** HN's own flagged-comment look: its collapse classes, `[N more]`, and the
 *  topic where `[flagged]` would sit. */
function comment(row: HTMLElement, h: Hidden, on: Handlers): void {
  const togg = row.querySelector('a.togg')
  const head = row.querySelector('.comhead')
  if (!togg || !head) return
  toggles.set(row, on.toggle)
  let reason = head.querySelector('.cleanscroll-reason')
  if (!reason) {
    reason = document.createElement('span')
    reason.className = 'cleanscroll-reason'
    const unv = head.querySelector('span[id^="unv_"]')
    if (unv) unv.after(reason)
    else head.querySelector('.navs')?.before(reason) ?? togg.before(reason)
  }
  setText(reason, h.revealed ? '' : ` [${h.label}]`)
  // Already collapsed by the reader or by HN: the label is all we add.
  if (row.dataset.cleanscrollState === undefined && row.classList.contains('coll')) row.dataset.cleanscrollState = 'native'
  if (row.dataset.cleanscrollState === 'native') return
  // Host state is only written on a change, so a reader who re-collapses a
  // shown comment by hand keeps it collapsed through our next repaint.
  const want = h.revealed ? 'shown' : 'hid'
  if (row.dataset.cleanscrollState === want) return
  row.dataset.cleanscrollState = want
  const hidden = want === 'hid'
  if (hidden) togg.setAttribute('data-cleanscroll-text', togg.textContent ?? '')
  row.classList.toggle('coll', hidden)
  row.classList.toggle('cleanscroll-coll', hidden)
  row.querySelector('td.votelinks')?.classList.toggle('nosee', hidden)
  row.querySelector('div.comment')?.classList.toggle('noshow', hidden)
  const below = kids(row)
  for (const k of below) own(k, row.id, hidden)
  togg.toggleAttribute(TOGGLE_ATTR, hidden)
  togg.textContent = hidden ? `[${togg.getAttribute('n') ?? below.length + 1} more]` : '[–]'
}

export function present(site: Site): Presenter {
  const companions = (row: Element): Element[] => site.companions?.(row) ?? []
  return {
    render(node, h, on) {
      if (node.classList.contains('comtr')) comment(node as HTMLElement, h, on)
      else story(node, h, on, companions(node))
    },
    clear(node) {
      const row = node as HTMLElement
      row.querySelector(':scope > .cleanscroll-hn-cell')?.remove()
      row.classList.remove('cleanscroll-hn-story')
      for (const r of companions(row)) {
        r.classList.remove('cleanscroll-gone')
        r.querySelector('.cleanscroll-hn-again')?.remove()
      }
      row.querySelector('.cleanscroll-reason')?.remove()
      if (row.dataset.cleanscrollState === 'hid') {
        row.classList.remove('coll', 'cleanscroll-coll')
        row.querySelector('td.votelinks')?.classList.remove('nosee')
        row.querySelector('div.comment')?.classList.remove('noshow')
        for (const k of kids(row)) own(k, row.id, false)
        const togg = row.querySelector('a.togg')
        togg?.removeAttribute(TOGGLE_ATTR)
        if (togg) togg.textContent = '[–]'
      }
      delete row.dataset.cleanscrollState
    },
    intact(node) {
      return !!node.querySelector(node.classList.contains('comtr') ? '.cleanscroll-reason' : ':scope > .cleanscroll-hn-cell')
    }
  }
}
