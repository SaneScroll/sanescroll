/** Test data for this site; never shipped. See src/sites/README.md.
 *  feeds     synthetic pages, served at the real origin by the end-to-end
 *            suite; html(posts) gets { id, n, text }, text already escaped.
 *            `granted` serves one on a host the reader turned CleanScroll on for
 *  samples   hand-written pages, and what extract() must read from each
 *
 * This site has no host of its own, so every feed is `granted`. The pages are
 * made up, each in a shape the detector has to find: articles, a card grid
 * beside a menu, and table rows. */

const page = (title, body) => `<!doctype html><html><head><title>${title}</title></head><body>
<header><nav><ul>
  <li><a href="/">Front page, everything posted today</a></li>
  <li><a href="/new">Newest posts from everyone here</a></li>
  <li><a href="/about">About this site and its rules</a></li>
</ul></nav></header>
<main>${body}</main>
<footer><ul>
  <li><a href="/privacy">Privacy policy and data handling</a></li>
  <li><a href="/terms">Terms of service for members</a></li>
  <li><a href="/contact">Contact the people who run this</a></li>
</ul></footer></body></html>`

export const feeds = [{
  name: 'articles',
  url: 'https://blog.example.org/',
  granted: true,
  posts: 'article',
  html: (posts) => page('A blog', posts.map((p) => `
<article class="post">
  <h2 class="post-title"><a href="/posts/${p.id}">Entry ${p.n + 1}</a></h2>
  <p class="byline">by Someone</p>
  <div class="post-body"><p>${p.text}</p></div>
</article>`).join(''))
}, {
  name: 'cards',
  url: 'https://forum.example.org/latest',
  granted: true,
  posts: '.topic-card',
  html: (posts) => page('A forum', `<div class="topic-list">${posts.map((p) => `
  <div class="topic-card unread">
    <a class="topic-link" href="/t/${p.id}">${p.text}</a>
    <span class="topic-meta">3 replies · 1h</span>
  </div>`).join('')}
  <div class="load-more"><a href="?page=2">More</a></div>
</div>`)
}]

export const samples = [{
  name: 'articles: the heading as the title, a link elsewhere and a byline',
  html: page('A blog', `
<article><header><h2><a href="https://harbour.example/tides">Spring tides reach the old pier</a></h2>
  <span class="byline">By Tide Watch</span></header>
  <p>The water came up past the second step for the first time in years.</p></article>
<article><h2><a href="/posts/2">Notes from the garden</a></h2>
  <p>The beans finally took after a cold start to the month.</p></article>`),
  want: [{
    key: 'g:https://harbour.example/tides',
    title: 'Spring tides reach the old pier',
    author: 'Tide Watch',
    linkDomain: 'harbour.example',
    text: 'The water came up past the second step for the first time in years.'
  }, {
    key: 'g:/posts/2',
    title: 'Notes from the garden',
    linkDomain: undefined,
    author: undefined
  }]
}, {
  name: 'cards: the largest run of alike cards, not the menu or the footer',
  html: page('A forum', `<section class="grid">
  ${['Ferry timetable changes this winter', 'Which bakery still does rye on Sundays?', 'Lost: a blue umbrella near the library', 'Volunteers wanted for the beach clean']
    .map((t, i) => `<div class="card card--small"><h3><a href="/t/${i}">${t}</a></h3><p>Started by a neighbour, ${i + 2} replies</p></div>`).join('')}
  <div class="card card--small promo"><p>Short</p></div>
</section>`),
  want: [
    { key: 'g:/t/0', title: 'Ferry timetable changes this winter', text: 'Started by a neighbour, 2 replies' },
    { key: 'g:/t/1' },
    { key: 'g:/t/2' },
    { key: 'g:/t/3' }
  ]
}, {
  name: 'table rows, the way link aggregators list stories',
  html: page('Links', `<table><tbody>
  ${['A gentle introduction to tide tables', 'Building a rain gauge from a bottle', 'The history of the lending library']
    .map((t, i) => `<tr class="story"><td class="rank">${i + 1}.</td><td><a href="https://e${i}.example/a">${t}</a> <span class="site">(e${i}.example)</span></td></tr>`).join('')}
</tbody></table>`),
  want: [
    { key: 'g:https://e0.example/a', linkDomain: 'e0.example', title: undefined },
    { key: 'g:https://e1.example/a' },
    { key: 'g:https://e2.example/a' }
  ]
}, {
  name: 'a page about one thing is left alone',
  html: page('One post', `<article><h1>Spring tides reach the old pier</h1>
  <p>The water came up past the second step for the first time in years, and the harbour office has started counting.</p></article>`),
  want: []
}]
