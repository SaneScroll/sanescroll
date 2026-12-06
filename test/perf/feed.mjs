/**
 * A heavy, X-shaped timeline for the performance suite: the old client's
 * `data-testid` markup, wrapped the way React Native Web wraps it, so each
 * tweet carries 150+ elements (X's own run 150-250). Never shipped.
 *
 * The page carries a small driver (`window.__perf`) that does what X does to
 * a timeline while the reader scrolls: appends cells, ticks counters inside
 * tweets, and churns the sidebar. It runs in the page's world, so its own
 * cost is the same with or without the extension.
 */

const CRYPTO = [
  'Just aped into a new memecoin, this one is going to 100x for sure. NFA but wagmi',
  'Bitcoin breaking resistance again. Diamond hands only. Have fun staying poor.',
  'My altcoin portfolio is up 400% this month. DeFi yields are insane right now.'
]
const NEUTRAL = [
  'Made sourdough for the first time this weekend and it actually rose properly.',
  'The new season of that documentary series is genuinely excellent, highly recommend.',
  'Spent the morning fixing a leaking tap. Plumbing is harder than it looks.',
  'Our cat has decided the laundry basket is hers now. No negotiation possible.',
  'Rain all week here. The garden is loving it, I am not.',
  'Finished the marathon in under four hours. Legs are destroyed but worth it.',
  'Reading a great history of the printing press. Strongly recommended for a long weekend.'
]

/** What tweet `n` says and who says it: every 10th is crypto, every 25th is
 *  from the account a rule filters, every 40th is an ad. */
export function tweetData(n) {
  const crypto = n % 10 === 3
  const text = crypto ? CRYPTO[n % CRYPTO.length] : NEUTRAL[n % NEUTRAL.length]
  return {
    id: String(1800000000000000000n + BigInt(n)),
    n,
    handle: n % 25 === 7 ? 'spambot' : `user${n % 97}`,
    name: n % 25 === 7 ? 'Spam Bot' : `Person ${n % 97}`,
    text: `${text} (#${n})`,
    ad: n % 40 === 11
  }
}

const C = 'css-175oi2r r-1iusvr4 r-16y2uox r-1777fci r-kzbkwu'
const T = 'css-1jxf684 r-bcqeeo r-1ttztb7 r-qvutc0 r-poiln3'
/** React Native Web's wrapper divs, `depth` deep. */
const wrap = (inner, depth = 2, cls = C) => {
  let out = inner
  for (let i = 0; i < depth; i++) out = `<div class="${cls}">${out}</div>`
  return out
}
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" class="r-4qtqp9 r-yyyyoo r-dnmrzs"><g><path d="${d}"></path></g></svg>`

function action(id, label, count) {
  return `<div class="${C}"><button data-testid="${id}" aria-label="${count} ${label}" role="button" type="button" class="${C}">
    ${wrap(`<div class="${C}"><div class="${C} r-xoduu5">${wrap('', 1)}${icon('M1.751 10c0-4.42')}</div>
      <div class="${C} r-1udh08x"><span data-testid="app-text-transition-container" class="${T}"><span class="${T}"><span class="${T} counter">${count}</span></span></span></div></div>`, 4)}
  </button></div>`
}

/** One cell, about 160 elements. */
export function cell(d) {
  const header = `
    <div data-testid="User-Name" class="${C}">
      ${wrap(`<a href="/${d.handle}" role="link" class="${C}">${wrap(`<div dir="ltr" class="${T}"><span class="${T}"><span class="${T}">${d.name}</span></span></div>`, 2)}</a>`, 2)}
      ${wrap(`${icon('M22.25 12c0-1.43')}`, 2)}
      ${wrap(`<a href="/${d.handle}" role="link" tabindex="-1" class="${C}"><div dir="ltr" class="${T}"><span class="${T}">@${d.handle}</span></div></a>`, 2)}
      ${wrap(`<div dir="ltr" aria-hidden="true" class="${T}"><span class="${T}">·</span></div>`, 1)}
      ${wrap(`<a href="/${d.handle}/status/${d.id}" dir="ltr" aria-label="Nov 25" role="link" class="${C}"><time datetime="2026-11-25T10:00:00.000Z">Nov 25</time></a>`, 1)}
      ${d.ad ? wrap(`<span class="${T}">Ad</span>`, 2) : ''}
    </div>`
  const avatar = `<div class="${C}">${wrap(`<div data-testid="Tweet-User-Avatar" class="${C}">${wrap(`<a href="/${d.handle}" role="link" tabindex="-1" class="${C}">${wrap(`<div class="${C}" style="background-image:none"></div><img alt="" draggable="true" class="css-9pa8cd">`, 3)}</a>`, 3)}</div>`, 2)}</div>`
  const caret = wrap(`<button aria-label="More" data-testid="caret" role="button" class="${C}">${wrap(icon('M3 12c0-1.1'), 2)}</button>`, 3)
  const body = `<div data-testid="tweetText" lang="en" dir="auto" class="${T}"><span class="${T}">${d.text}</span></div>`
  const actions = `<div role="group" aria-label="2 replies, 1 repost, 9 likes" class="${C}">
    ${action('reply', 'Replies. Reply', 2)}${action('retweet', 'reposts. Repost', 1)}${action('like', 'Likes. Like', 9 + (d.n % 50))}
    ${action('bookmark', 'Bookmark', '')}${wrap(`<a href="/${d.handle}/status/${d.id}/analytics" class="${C}">${wrap(icon('M8.75 21V3h2v18h-2'), 2)}<span class="${T} counter">${100 + d.n}</span></a>`, 2)}
  </div>`
  return `<div data-testid="cellInnerDiv" class="${C}"><div class="${C}"><div class="${C}">
<article data-testid="tweet" role="article" tabindex="0" aria-labelledby="id__${d.n}" class="${C} r-18u37iz r-1ny4l3l">
  ${wrap(`${wrap(`<div class="${C} r-18kxxzh">${avatar}</div>`, 2)}
    <div class="${C} r-1iusvr4">
      ${wrap(`${wrap(header, 2)}${caret}`, 2)}
      ${wrap(body, 3)}
      ${wrap(`<div class="${C} r-9aw3ui">${wrap('<div class="media"></div>', 3)}</div>`, 1)}
      ${wrap(actions, 3)}
    </div>`, 3)}
</article></div></div></div>`
}

function sidebar() {
  const rows = Array.from({ length: 12 }, (_, i) => wrap(`<div class="${C}" data-testid="trend"><span class="${T}">Trending #${i}</span><span class="${T} posts">${1000 + i * 37} posts</span></div>`, 3)).join('')
  return `<div data-testid="sidebarColumn" class="${C}">${wrap(`<div aria-label="Timeline: Trending now">${rows}</div><div class="${C}"><span class="${T}" id="clock">0</span></div>`, 4)}</div>`
}

/** Runs in the page. Kept as a function so it is written as code, not as a
 *  string, and serialised into the page. */
function driver() {
  const longtasks = []
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) longtasks.push({ start: e.startTime, duration: e.duration })
    }).observe({ type: 'longtask', buffered: true })
  } catch {}

  const timeline = () => document.querySelector('[aria-label="Timeline: Your Home Timeline"]')
  let next = 0
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()))

  /** Frame-to-frame times while `run` runs. */
  async function framed(run) {
    const times = []
    let last = performance.now()
    let on = true
    const tick = (t) => {
      times.push(t - last)
      last = t
      if (on) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    await run()
    on = false
    await frame()
    return times
  }

  window.__perf = {
    longtasks,
    setNext(n) { next = n },
    /** Appends `total` cells, `perFrame` a frame, scrolling down as it goes:
     *  what a fast flick through an infinite timeline does. */
    scrollInsert(total, perFrame) {
      return framed(async () => {
        const list = timeline()
        let done = 0
        while (done < total) {
          const html = []
          for (let i = 0; i < perFrame && done < total; i++, done++) html.push(window.__cell(window.__data(next++)))
          list.insertAdjacentHTML('beforeend', html.join(''))
          window.scrollBy(0, 900)
          await frame()
        }
        // Let the content script's frame-coalesced repaint and the observer run.
        for (let i = 0; i < 10; i++) await frame()
      })
    },
    /** `total` changes that are not posts, spread over `ms`: like counters
     *  ticking inside tweets (React swaps the text node, or the span), and
     *  the sidebar's trends and clock. */
    churn(total, ms) {
      return framed(async () => {
        const counters = [...document.querySelectorAll('article .counter')]
        const trends = [...document.querySelectorAll('[data-testid="sidebarColumn"] .posts')]
        const clock = document.getElementById('clock')
        const gap = ms / total
        const start = performance.now()
        for (let i = 0; i < total; i++) {
          const kind = i % 4
          if (kind === 0) {
            // A counter's text node replaced: what textContent = n does.
            const c = counters[(i * 7) % counters.length]
            c.textContent = String(Number(c.textContent || 0) + 1)
          } else if (kind === 1) {
            // A counter's span replaced: the digit-roll animation.
            const c = counters[(i * 13) % counters.length]
            const span = document.createElement('span')
            span.className = c.className
            span.textContent = String(Number(c.textContent || 0) + 1)
            c.replaceWith(span)
            counters[(i * 13) % counters.length] = span
          } else if (kind === 2) {
            const t = trends[i % trends.length]
            const span = document.createElement('span')
            span.className = t.className
            span.textContent = `${1000 + i} posts`
            t.replaceWith(span)
            trends[i % trends.length] = span
          } else {
            clock.textContent = String(i)
          }
          const due = start + (i + 1) * gap
          const wait = due - performance.now()
          if (wait > 0) await new Promise((r) => setTimeout(r, wait))
        }
        for (let i = 0; i < 10; i++) await frame()
      })
    },
    idle(ms) {
      return framed(() => new Promise((r) => setTimeout(r, ms)))
    }
  }
}

export function page(count) {
  const cells = Array.from({ length: count }, (_, n) => cell(tweetData(n))).join('\n')
  return `<!doctype html><html lang="en" dir="ltr" style="background-color:#fff"><head><meta charset="utf-8"><title>Home / X</title>
<style>body{margin:0;font-family:system-ui;color:rgb(15,20,25);background:#fff}main{display:flex;justify-content:center}
[data-testid="primaryColumn"]{width:600px;border:1px solid #eee}[data-testid="sidebarColumn"]{width:350px;margin-left:24px}
article{display:block;padding:12px 16px;border-bottom:1px solid #eee}.media{height:180px;background:#ddd;border-radius:16px;margin-top:8px}
[role="group"]{display:flex;justify-content:space-between;margin-top:8px}button{background:none;border:0}</style>
</head><body><div id="react-root"><main role="main">
<div data-testid="primaryColumn" class="${C}"><section role="region" class="${C}">
<div aria-label="Timeline: Your Home Timeline" class="${C}" style="position:relative">${cells}</div>
</section></div>${sidebar()}</main></div>
<script>
window.__data = ${tweetData.toString()};
window.__cell = ${cell.toString()};
const wrap = ${wrap.toString()};
const icon = ${icon.toString()};
${action.toString()}
const C = ${JSON.stringify(C)}, T = ${JSON.stringify(T)};
const CRYPTO = ${JSON.stringify(CRYPTO)}, NEUTRAL = ${JSON.stringify(NEUTRAL)};
(${driver.toString()})();
window.__perf.setNext(${count});
</script></body></html>`
}
