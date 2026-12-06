// SaneScroll site: theme toggle, nav edge, reveal-on-scroll and the sandbox.

const root = document.documentElement

// ── Theme: auto until the reader picks one, then remembered.
const themeBtn = document.getElementById('theme')
const dark = () => root.dataset.theme === 'dark' || (root.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
themeBtn?.addEventListener('click', () => {
  const next = dark() ? 'light' : 'dark'
  root.dataset.theme = next
  try { localStorage.setItem('theme', next) } catch {}
})

// ── Nav gets its hairline once the page moves.
const nav = document.querySelector('.nav')
const edge = () => nav?.classList.toggle('scrolled', scrollY > 8)
addEventListener('scroll', edge, { passive: true })
edge()

// ── Sections rise in as they arrive.
const rise = new IntersectionObserver((seen) => {
  for (const e of seen) if (e.isIntersecting) { e.target.classList.add('in'); rise.unobserve(e.target) }
}, { rootMargin: '0px 0px -8% 0px' })
for (const el of document.querySelectorAll('.rv')) rise.observe(el)

// ── Sandbox
const box = document.getElementById('sandbox')
if (box) sandbox(box)

function sandbox(box) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

  const PLATFORMS = [
    ['x', 'X', '#000', '𝕏'], ['reddit', 'Reddit', '#ff4500', 'r'], ['youtube', 'YouTube', '#f00', '▶'],
    ['hn', 'Hacker News', '#ff6600', 'Y'], ['bsky', 'Bluesky', '#1083fe', '🦋'], ['masto', 'Mastodon', '#6364ff', 'm']
  ]
  const ACTIONS = [['collapse', 'Collapse'], ['blur', 'Blur'], ['dim', 'Dim'], ['vanish', 'Remove']]
  const CHIPS = [
    ['football', 'football'], ['crypto hype', 'crypto hype'], ['rage bait', 'rage bait'],
    ['AI slop', 'AI slop'], ['@moon_signals', '@moon_signals', true], ['is:ad', 'is:ad', true]
  ]

  // One feed, drawn in each site's shape. `tags` stand in for what the model
  // would judge; typed filters match words.
  const POSTS = [
    { who: 'Matchday Pulse', h: 'matchdaypulse', sub: 'soccer', dom: 'matchdaypulse.com', tags: ['football'],
      text: "That second-half press was pure geometry. Three passes, two lines broken, one goal. Football at its best ⚽",
      title: 'Every goal from Matchday 14, with the tactics behind them', th: 'MATCHDAY 14', hue: 142, len: '18:42' },
    { who: 'Lena Ortiz', h: 'lena_codes', sub: 'programming', dom: 'lena.dev', tags: [],
      text: 'Rewrote our build script in 400 lines of plain Node. Nine times faster, zero dependencies, and I finally understand it.',
      title: 'I rewrote our build in 400 lines and it got 9× faster', th: '9× FASTER', hue: 210, len: '12:05' },
    { who: 'Moon Signals', h: 'moon_signals', sub: 'CryptoMoonShots', dom: 'moonsignals.io', tags: ['crypto hype'],
      text: "$MOON is about to 100x. Not financial advice, but you'd be insane to sit this one out 🚀🚀🚀",
      title: 'This coin will 100x before Christmas (last chance)', th: '100× 🚀', hue: 45, len: '9:59' },
    { who: 'Kim Astro', h: 'astro_kim', sub: 'space', dom: 'esawebb.org', tags: [],
      text: "Webb's new image of the Cat's Paw nebula is three years of data in one frame. Zoom into the top left.",
      title: "Webb's Cat's Paw nebula: three years of data in one frame", th: 'NEBULA', hue: 280, len: '6:31' },
    { who: 'Hot Takes Daily', h: 'hot_takes_daily', sub: 'unpopularopinion', dom: 'hottakes.news', tags: ['rage bait'],
      text: 'Unpopular opinion: anyone who still uses tabs should not be allowed near a codebase. Fight me.',
      title: 'Tabs users are ruining software and nobody will say it', th: 'THEY LIED', hue: 0, len: '14:20' },
    { who: 'Growth Hacker AI', h: 'growthhacker_ai', sub: 'productivity', dom: 'promptpro.ai', tags: ['AI slop'],
      text: '🧵 10 ChatGPT prompts that will 10x your productivity. Number 7 changed my life. Bookmark this.',
      title: '10 AI prompts that will replace your job (number 7 is insane)', th: '10 PROMPTS', hue: 320, len: '21:07' },
    { who: 'DeskPro', h: 'deskpro', sub: 'promoted', dom: 'deskpro.shop', tags: ['is:ad'], ad: true,
      text: 'Your back will thank you. Standing desks, 30% off this week only.',
      title: 'Standing desks, 30% off this week only', th: '30% OFF', hue: 25, len: '0:30' },
    { who: 'Bread Head', h: 'breadhead', sub: 'Sourdough', dom: 'breadhead.blog', tags: [],
      text: 'Seventy-two hour cold ferment, and the crumb was worth every minute of the wait.',
      title: 'What a 72-hour cold ferment does to sourdough', th: 'CRUMB', hue: 30, len: '8:14' },
    { who: 'Transfer Talk', h: 'transfertalk', sub: 'soccer', dom: 'transfertalk.co', tags: ['football'],
      text: 'The transfer window rumour mill is officially open: fourteen links to one striker before lunch.',
      title: 'Fourteen transfer rumours in one morning, ranked', th: 'DONE DEAL?', hue: 200, len: '11:48' }
  ]

  const state = { pf: 'x', act: 'collapse', on: new Set(['football', 'crypto hype']), typed: [], shown: new Set(), notAbout: new Set() }

  const feed = box.querySelector('#sbx-feed')
  const bar = box.querySelector('.sbx-bar')
  const chips = box.querySelector('#sbx-chips')
  const seg = box.querySelector('#sbx-act')

  // Tabs
  for (const [id, name, color, mark] of PLATFORMS) {
    const b = document.createElement('button')
    b.className = 'tab'; b.type = 'button'; b.role = 'tab'; b.dataset.pf = id
    b.innerHTML = `<span class="fav" style="background:${color}" aria-hidden="true">${mark}</span>${esc(name)}`
    b.addEventListener('click', () => { state.pf = id; state.shown.clear(); draw() })
    bar.append(b)
  }
  // Actions
  for (const [id, name] of ACTIONS) {
    const b = document.createElement('button')
    b.type = 'button'; b.role = 'radio'; b.dataset.act = id; b.textContent = name
    b.addEventListener('click', () => { state.act = id; draw() })
    seg.append(b)
  }
  // Filter chips, plus one you type
  function chip(key, label, rule, removable) {
    const b = document.createElement('button')
    b.type = 'button'; b.className = 'chip' + (rule ? ' rule' : ''); b.dataset.key = key
    b.innerHTML = esc(label) + (removable ? '<span class="x" aria-hidden="true">×</span>' : '')
    b.addEventListener('click', () => {
      if (removable) { state.typed = state.typed.filter((t) => t !== key); state.on.delete(key); b.remove() }
      else state.on.has(key) ? state.on.delete(key) : state.on.add(key)
      draw()
    })
    return b
  }
  for (const [key, label, rule] of CHIPS) chips.append(chip(key, label, rule))
  const add = document.createElement('label')
  add.className = 'add'
  add.innerHTML = '<input type="text" placeholder="+ type a topic…" aria-label="Add a filter" maxlength="28">'
  chips.append(add)
  const input = add.querySelector('input')
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return
    const t = input.value.trim()
    if (!t || state.typed.includes(t)) return
    state.typed.push(t); state.on.add(t); input.value = ''
    add.before(chip(t, t, t.startsWith('@') || t.includes(':'), true))
    draw()
  })

  /** The filter a post falls under, if any. */
  function match(p, i) {
    if (state.notAbout.has(i)) return null
    for (const key of state.on) {
      if (p.tags.includes(key)) return key
      if (key === `@${p.h}`) return key
      if (state.typed.includes(key)) {
        const k = key.toLowerCase()
        const hay = `${p.text} ${p.title} ${p.who} @${p.h} ${p.sub} ${p.dom}`.toLowerCase()
        if (k.startsWith('site:') ? p.dom.includes(k.slice(5)) : hay.includes(k)) return key
      }
    }
    return null
  }

  const av = (p, cls = 'av') => `<span class="${cls}" style="background:linear-gradient(135deg,hsl(${p.hue} 70% 62%),hsl(${(p.hue + 40) % 360} 65% 42%))" aria-hidden="true"></span>`

  /** The bar each site's own filtered post shows. Same box hidden or shown. */
  function ssb(p, t, shown) {
    const pf = state.pf
    const not = `<button type="button" class="not" data-do="not">Not ${esc(t)}</button>`
    const tog = (show, hide) => `<button type="button" data-do="toggle" aria-expanded="${shown}">${shown ? hide : show}</button>`
    if (pf === 'hn') {
      return `<div class="ssb"><span class="lab">(${esc(p.dom)}) · filtered: ${esc(t)}</span><span class="sep">·</span>${tog('show', 'hide')}<span class="sep sep-not">·</span>${not}</div>`
    }
    const lab = {
      x: shown ? `Shown · ${esc(t)}` : `Filtered · ${esc(t)}`,
      bsky: shown ? `Shown · ${esc(t)}` : `Filtered · ${esc(t)}`,
      reddit: shown ? `Shown again · ${esc(t)}` : `Hidden by SaneScroll: ${esc(t)}`,
      youtube: `<span class="ch">${esc(p.who)}</span> · ${shown ? 'Shown' : 'Filtered'}: ${esc(t)}`,
      masto: shown ? `Shown · ${esc(t)}` : `Filtered: ${esc(t)}`
    }[pf]
    const show = pf === 'masto' ? 'Show anyway' : 'Show'
    // Wrong comes before the toggle, so the toggle never moves.
    return `<div class="ssb"><span class="lab">${lab}</span>${not}${tog(show, 'Hide')}</div>`
  }

  const ss = (p, t, shown) => `<div class="ss"><div>${t ? ssb(p, t, shown) : ''}</div></div>`
  const fold = (inner) => `<div class="fold"><div><div class="body">${inner}</div></div></div>`

  function post(p, i, n) {
    const t = match(p, i)
    const shown = !!t && state.shown.has(i)
    const cls = ['post', t && !shown ? `h a-${state.act}` : '', t && shown ? `r a-${state.act}` : ''].join(' ')
    const s = ss(p, t, shown)
    const ad = p.ad ? '<div class="ad">Ad</div>' : ''
    let inner
    switch (state.pf) {
      case 'x':
        inner = `${av(p)}<div><div class="hd"><b>${esc(p.who)}</b><span>@${esc(p.h)} · ${i + 1}h</span></div>${s}${fold(`<div class="txt">${esc(p.text)}</div>${ad}<div class="acts"><span>💬 ${12 + i * 7}</span><span>⟲ ${3 + i * 4}</span><span>♡ ${40 + i * 31}</span><span>⇪</span></div>`)}</div>`
        break
      case 'bsky':
        inner = `${av(p)}<div><div class="hd"><b>${esc(p.who)}</b><span>@${esc(p.h)}.bsky.social · ${i + 1}h</span></div>${s}${fold(`<div class="txt">${esc(p.text)}</div><div class="acts"><span>💬 ${4 + i}</span><span>⟲ ${2 + i * 2}</span><span>♡ ${18 + i * 9}</span></div>`)}</div>`
        break
      case 'masto':
        inner = `${av(p)}<div><div class="hd"><b>${esc(p.who)}</b><span>@${esc(p.h)}@mastodon.social</span></div>${s}${fold(`<div class="txt">${esc(p.text)}</div><div class="acts"><span>↩ ${3 + i}</span><span>⟲ ${1 + i * 2}</span><span>★ ${9 + i * 5}</span></div>`)}</div>`
        break
      case 'reddit':
        inner = `<div class="hd">${av(p)}<b>r/${esc(p.sub)}</b><span>· ${i + 2}h</span>${p.ad ? '<span>· Promoted</span>' : ''}</div>${s}${fold(`<div class="ttl">${esc(p.title)}</div><div class="txt">${esc(p.text)}</div><div class="acts"><span>⇧ ${(i + 1) * 213}</span><span>💬 ${40 + i * 11}</span><span>Share</span></div>`)}`
        break
      case 'youtube':
        inner = `${s}${fold(`<div class="vid"><div class="th" style="background:linear-gradient(135deg,hsl(${p.hue} 65% 45%),hsl(${(p.hue + 50) % 360} 60% 25%))"><i>${esc(p.th)}</i><em>${p.len}</em></div><div><div class="ttl">${esc(p.title)}</div><div class="meta">${esc(p.who)}<br>${p.ad ? 'Sponsored' : `${(i + 2) * 37}K views · ${i + 1} days ago`}</div></div></div>`)}`
        break
      case 'hn':
        inner = `<span class="rk">${n}.</span><div>${s}${fold(`<div class="ttl">${esc(p.title)} <span class="dom">(${esc(p.dom)})</span></div><div class="sub">${(i + 3) * 29} points by ${esc(p.h)} ${i + 1} hours ago | ${12 + i * 9} comments</div>`)}</div>`
        break
    }
    return `<div class="pw${t && !shown && state.act === 'vanish' ? ' vanish' : ''}" data-i="${i}"><article class="${cls}">${inner}</article></div>`
  }

  let firstDraw = true
  function draw() {
    for (const b of bar.querySelectorAll('.tab')) b.setAttribute('aria-selected', String(b.dataset.pf === state.pf))
    for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.act === state.act))
    for (const b of chips.querySelectorAll('.chip')) b.setAttribute('aria-pressed', String(state.on.has(b.dataset.key)))
    const list = state.pf === 'hn' ? POSTS.filter((p) => !p.ad) : POSTS
    const html = list.map((p, n) => post(p, POSTS.indexOf(p), n + 1)).join('')
    const shell = state.pf === 'hn' ? `<div class="hn-top"><b>Y</b><strong>Hacker News</strong> new | past | comments | ask | show</div>` : ''
    const next = `<div class="pf-${state.pf}">${shell}${html}</div>`
    // Same platform: patch posts in place so transitions run. New platform: redraw.
    const cur = feed.firstElementChild
    if (!firstDraw && cur?.className === `pf-${state.pf}`) {
      const tmp = document.createElement('div')
      tmp.innerHTML = next
      const fresh = tmp.firstElementChild.querySelectorAll('.pw')
      cur.querySelectorAll('.pw').forEach((old, k) => {
        const nw = fresh[k]
        old.className = nw.className
        const a = old.firstElementChild, b = nw.firstElementChild
        a.className = b.className
        const oss = a.querySelector('.ss > div'), nss = b.querySelector('.ss > div')
        if (oss.innerHTML !== nss.innerHTML) oss.innerHTML = nss.innerHTML
      })
    } else {
      feed.innerHTML = next
      feed.scrollTop = 0
    }
    firstDraw = false
    const hidden = list.filter((p) => match(p, POSTS.indexOf(p))).length
    box.querySelector('#sbx-n').textContent = hidden
    box.querySelector('#sbx-of').textContent = list.length
  }

  feed.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]')
    if (!b) return
    const pw = b.closest('.pw')
    const i = Number(pw.dataset.i)
    if (b.dataset.do === 'toggle') state.shown.has(i) ? state.shown.delete(i) : state.shown.add(i)
    else {
      state.notAbout.add(i); state.shown.delete(i)
      thanks(pw)
    }
    draw()
  })

  function thanks(pw) {
    const t = document.createElement('div')
    t.className = 'thanks'
    t.textContent = 'Got it. SaneScroll learns from this.'
    pw.firstElementChild.append(t)
    requestAnimationFrame(() => t.classList.add('on'))
    setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.remove(), 400) }, 1800)
  }

  draw()
}
