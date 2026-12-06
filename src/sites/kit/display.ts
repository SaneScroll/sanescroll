import type { Site, Presenter, Display } from '../types.js'

/** Faded in place. Pointing at the post, or tabbing into it, brings it back. */
export const DIMMED = 'cleanscroll-dimmed'
/** Gone from the page; CleanScroll's own control counts it and can bring it back. */
export const VANISHED = 'cleanscroll-vanished'

/**
 * Wraps a site's presenter with the two actions that look the same on every
 * site. A dimmed post keeps its place and its own controls, so the site has
 * nothing to draw; a removed one leaves nothing to draw on. Once the reader
 * brings a removed post back, it gets the site's collapsed treatment opened,
 * so it can be hidden again from where it stands.
 */
export function display(site: Site, inner: Presenter): Display {
  const targetOf = (node: Element) => site.target?.(node) ?? node
  const parts = (node: Element) => [targetOf(node), ...(site.companions?.(node) ?? [])]
  const mark = (node: Element, dim: boolean, vanish: boolean) => {
    for (const el of parts(node)) {
      el.classList.toggle(DIMMED, dim)
      el.classList.toggle(VANISHED, vanish)
    }
  }
  /** What each post was last drawn as. Feeds repaint on every mutation, and
   *  a post whose verdict, action and state are unchanged, with everything
   *  drawn for it still in place, is left alone: no reads, no writes. */
  const drawn = new WeakMap<Element, string>()
  return {
    render(node, h, on) {
      const shape = `${h.key}\n${h.label}\n${h.action}\n${h.revealed}`
      if (drawn.get(node) === shape && (inner.intact?.(node) ?? false)) return
      drawn.set(node, shape)
      if (h.action === 'dim' || (h.action === 'vanish' && !h.revealed)) {
        inner.clear(node)
        mark(node, h.action === 'dim' && !h.revealed, h.action === 'vanish')
        return
      }
      mark(node, false, false)
      inner.render(node, { ...h, action: h.action === 'blur' ? 'blur' : 'collapse' }, on)
    },
    clear(node) {
      if (!drawn.delete(node)) return
      mark(node, false, false)
      inner.clear(node)
    }
  }
}
