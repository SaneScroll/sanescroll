/**
 * Reads the host feed's own look off a post element so the hidden-post strip
 * inherits it. Hardcoding a palette per platform is what makes an extension
 * look bolted on: the platforms ship several themes each (X alone has three),
 * and they change them without notice.
 */
export interface HostTheme {
  fg: string
  bg: string
  line: string
  font: string
  radius: string
  size: string
}

const TRANSPARENT = /^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/

/** A feed card usually paints nothing of its own; the colour that reads as
 *  "the background here" belongs to an ancestor. */
function nearestBackground(el: Element): string {
  let node: Element | null = el
  while (node) {
    const bg = getComputedStyle(node).backgroundColor
    if (bg && !TRANSPARENT.test(bg.replace(/\s/g, ''))) return bg
    node = node.parentElement
  }
  return 'Canvas'
}

/** Border radius of the nearest ancestor that actually rounds its corners, so
 *  the strip matches a card-based feed and stays square on a flat one. */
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
  const s = getComputedStyle(post)
  return {
    fg: s.color || 'CanvasText',
    bg: nearestBackground(post),
    line: `color-mix(in srgb, ${s.color || 'CanvasText'} 16%, transparent)`,
    font: s.fontFamily || 'system-ui, sans-serif',
    radius: nearestRadius(post),
    size: clamp(parseFloat(s.fontSize))
  }
}

/** Hacker News sets 10pt and X sets 15px; a fixed strip size looks pasted on
 *  one of them whichever number we pick. */
function clamp(px: number): string {
  return `${Math.min(15, Math.max(12, Number.isFinite(px) ? px : 14))}px`
}

export function applyTheme(el: HTMLElement, t: HostTheme): void {
  el.style.setProperty('--sift-fg', t.fg)
  el.style.setProperty('--sift-bg', t.bg)
  el.style.setProperty('--sift-line', t.line)
  el.style.setProperty('--sift-font', t.font)
  el.style.setProperty('--sift-radius', t.radius)
  el.style.setProperty('--sift-size', t.size)
}
