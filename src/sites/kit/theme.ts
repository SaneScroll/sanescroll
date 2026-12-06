/**
 * The two things the hidden-post strip cannot inherit from the post through
 * CSS. Its font and colour it does inherit (see strip.css), so a theme switch
 * reaches it without a repaint; hardcoding a palette per platform is what
 * makes an extension look bolted on, as the platforms ship several themes
 * each and change them without notice. What is left is read off the page:
 *
 *   bg       the veil's tint. A feed card usually paints nothing of its own,
 *            and the colour that reads as "the background here" belongs to
 *            an ancestor, which inheritance cannot reach.
 *   radius   the nearest rounded corner, so the veil fits a card and stays
 *            square on a flat feed.
 */
export interface HostTheme {
  bg: string
  radius: string
}

const TRANSPARENT = /^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/

export function nearestBackground(el: Element): string {
  let node: Element | null = el
  while (node) {
    const bg = getComputedStyle(node).backgroundColor
    if (bg && !TRANSPARENT.test(bg.replace(/\s/g, ''))) return bg
    node = node.parentElement
  }
  return 'Canvas'
}

function nearestRadius(el: Element): string {
  let node: Element | null = el
  for (let i = 0; node && i < 4; i++) {
    const r = getComputedStyle(node).borderTopLeftRadius
    if (r && r !== '0px') return r
    node = node.parentElement
  }
  return '0px'
}

export function hostTheme(post: Element): HostTheme {
  return { bg: nearestBackground(post), radius: nearestRadius(post) }
}

export function applyTheme(el: HTMLElement, t: HostTheme): void {
  el.style.setProperty('--cleanscroll-bg', t.bg)
  el.style.setProperty('--cleanscroll-radius', t.radius)
}
