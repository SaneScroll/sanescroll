import { nearestBackground } from '../../sites/kit/index.js'

type Kid = Node | string | null | undefined | false
type Attrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => void)>

/** An element with attributes, listeners (`onclick`) and children. False and
 *  null attributes are left off, so a flag can be written inline. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue
    if (typeof v === 'function') el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) el.append(kid)
  return el
}

const SVG = 'http://www.w3.org/2000/svg'

/** SaneScroll's mark in currentColor, for controls drawn in a site's own colours. */
export function glyph(): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('class', 'glyph')
  svg.setAttribute('aria-hidden', 'true')
  // One strip folded into an S; the faint middle run is the part folded under.
  svg.setAttribute('fill', 'none')
  for (const [d, faint] of [['M13.5 3.5H6a2.25 2.25 0 0 0 0 4.5', false], ['M10 8a2.25 2.25 0 0 1 0 4.5H2.5', false], ['M6 8h4', true]] as const) {
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', d)
    path.setAttribute('stroke', 'currentColor')
    path.setAttribute('stroke-width', '1.6')
    if (faint) path.setAttribute('stroke-opacity', '.4')
    svg.append(path)
  }
  return svg
}

function rgb(color: string): [number, number, number] | null {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(color)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

/**
 * SaneScroll's control in the page's own colours and type, read off a post: the
 * same reasoning as the hidden-post strip (kit/theme.ts). The text colour is
 * the post's when it reads well on that background; sites often set it on an
 * inner element only, which leaves the post's own colour unreadable.
 */
export function themeOf(el: Element): Record<string, string> {
  const css = getComputedStyle(el)
  const bg = nearestBackground(el)
  const back = rgb(bg)
  const dark = back ? luminance(back) < 0.3 : matchMedia('(prefers-color-scheme: dark)').matches && getComputedStyle(document.documentElement).colorScheme.includes('dark')
  const fore = rgb(css.color)
  const contrast = back && fore
    ? (Math.max(luminance(back), luminance(fore)) + 0.05) / (Math.min(luminance(back), luminance(fore)) + 0.05)
    : 0
  return {
    '--bg': back ? bg : dark ? 'rgb(21 24 28)' : 'rgb(255 255 255)',
    '--fg': contrast >= 4.5 ? css.color : dark ? 'rgb(231 233 234)' : 'rgb(15 20 25)',
    '--font': css.fontFamily || 'system-ui',
    '--shadow': dark
      ? '0 0 0 1px rgb(255 255 255 / .04), 0 12px 32px rgb(0 0 0 / .55)'
      : '0 1px 2px rgb(0 0 0 / .06), 0 12px 32px rgb(0 0 0 / .14)',
    'color-scheme': dark ? 'dark' : 'light'
  }
}

export function applyVars(el: HTMLElement, vars: Record<string, string>): void {
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v)
}

/** Brings a post into view and marks it for a moment, so the eye finds it. */
export function flash(el: Element): void {
  el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  el.classList.remove('sanescroll-flash')
  void (el as HTMLElement).offsetWidth
  el.classList.add('sanescroll-flash')
  setTimeout(() => el.classList.remove('sanescroll-flash'), 1600)
}
