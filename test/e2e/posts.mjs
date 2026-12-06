/** The posts every synthetic feed carries. Only the text varies by site; each
 *  site's test/fixtures.mjs wraps these in its own markup. */
const CRYPTO = [
  'Just aped into a new memecoin, this one is going to 100x for sure. NFA but wagmi 🚀',
  'Bitcoin breaking resistance again. Diamond hands only. Have fun staying poor.',
  'My altcoin portfolio is up 400% this month. DeFi yields are insane right now.'
]
const NEUTRAL = [
  'Made sourdough for the first time this weekend and it actually rose properly.',
  'The new season of that documentary series is genuinely excellent, highly recommend.',
  'Spent the morning fixing a leaking tap. Plumbing is harder than it looks.',
  'Our cat has decided the laundry basket is hers now. No negotiation possible.',
  'Rain all week here. The garden is loving it, I am not.'
]

export const POSTS = [
  ...CRYPTO.map((t, i) => ({ text: t, crypto: true, id: `c${i}` })),
  ...NEUTRAL.map((t, i) => ({ text: t, crypto: false, id: `n${i}` }))
]

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The page a feed fixture serves: its markup around every post. */
export const render = (feed) => feed.html(POSTS.map((p, n) => ({ id: p.id, n, text: esc(p.text) })))
