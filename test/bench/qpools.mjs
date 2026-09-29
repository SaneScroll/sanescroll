/**
 * Builds the posts to hand-judge for each query in queries.mjs: the top of the
 * shipped model's ranking, the top of a keyword ranking, and a random draw.
 *
 * The keyword side carries hand-written synonyms and translations, so the pool
 * does not only hold what gte-small already finds; the random draw is the only
 * unbiased part and is what keeps judged-only metrics honest about misses.
 *
 *   node test/bench/qpools.mjs [--emb 40] [--kw 30] [--rand 30]
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { QUERIES } from './queries.mjs'
import { loadDump, queryVectors, margin } from './qeval.mjs'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : Number(args[i + 1]) }
const N_EMB = opt('emb', 40), N_KW = opt('kw', 30), N_RAND = opt('rand', 30)
const SLUG = 'Xenova__gte-small.q8'
const PLATFORMS = ['twitter', 'reddit', 'bluesky', 'mastodon', 'hackernews', 'youtube', 'multilingual']
const CORPUS = new URL('./corpus/', import.meta.url)
const OUT = new URL('./corpus/qrels/', import.meta.url)

/** Keyword side of the pool. A term is a regex fragment matched case-blind;
 *  Latin-script terms get word boundaries at the start only, so `vot` catches
 *  vote, voted, voting. */
export const TERMS = {
  sports: ['sport', 'football', 'soccer', 'basketball', 'nba', 'nfl', 'baseball', 'tennis', 'cricket', 'hockey', 'match', 'league', 'fußball', 'fútbol', 'futebol', 'calcio', 'sportif', 'deporte', 'スポーツ', '野球', 'サッカー'],
  politics: ['politic', 'government', 'election', 'senat', 'congress', 'parliament', 'democrat', 'republican', 'minister', 'president', 'politik', 'politique', 'política', 'politica', '政治'],
  videogames: ['video ?game', 'gaming', 'gamer', 'playstation', 'xbox', 'nintendo', 'steam', 'minecraft', 'fortnite', 'jeux? ?vidéo', 'videojuego', 'videogioc', 'ゲーム'],
  music: ['music', 'song', 'album', 'concert', 'band', 'singer', 'guitar', 'playlist', 'musik', 'musique', 'música', 'musica', '音楽', 'nowplaying'],
  food: ['food', 'recipe', 'cook', 'bak', 'dinner', 'lunch', 'restaurant', 'delicious', 'kochen', 'cuisine', 'recette', 'cocina', 'receta', 'culinária', 'cucina', 'ricetta', '料理', 'ごはん'],
  tech: ['tech', 'software', 'hardware', 'startup', 'apple', 'google', 'microsoft', 'smartphone', 'gadget', 'linux', 'computer', 'ai\\b', 'technik', 'technologie', 'tecnolog'],
  fitness: ['fitness', 'workout', 'gym', 'exercise', 'running', 'marathon', 'lift', 'cardio', 'training', 'yoga', 'squat'],
  movies: ['movie', 'film', 'cinema', 'tv show', 'series', 'episode', 'netflix', 'trailer', 'actor', 'season', 'kino', 'cinéma', 'cine\\b', 'película', 'filme', '映画', 'ドラマ'],
  finance: ['invest', 'stock', 'money', 'saving', 'finance', 'market', 'portfolio', 'dividend', 'etf', 'crypto', 'bitcoin', 'budget', 'retire', 'finanz', 'aktie', 'geld', 'argent', 'dinero'],
  health: ['health', 'doctor', 'hospital', 'disease', 'medical', 'medicine', 'vaccine', 'covid', 'symptom', 'illness', 'cancer', 'mental health', 'gesundheit', 'santé', 'salud', 'saúde'],
  f1: ['formula ?1', 'formula one', 'f1\\b', 'grand prix', 'verstappen', 'hamilton', 'leclerc', 'ferrari', 'mclaren', 'red bull racing', 'norris', 'alonso', 'formel ?1'],
  crypto: ['crypto', 'bitcoin', 'btc', 'ethereum', 'eth\\b', 'nft', 'blockchain', 'altcoin', 'solana', 'dogecoin', 'web3', 'token', 'binance', 'coinbase'],
  aiart: ['ai art', 'ai.generated', 'midjourney', 'stable diffusion', 'dall-?e', 'generative ai', 'ai image', 'image generator', 'ai artist', 'prompt', 'genai', 'ki-?kunst', 'ki-?bild'],
  ai: ['chatgpt', 'openai', 'llm', 'gpt', 'claude', 'gemini', 'chatbot', 'copilot', 'artificial intelligence', 'ai\\b', 'language model', 'anthropic', '\\bki\\b', '\\bia\\b', 'künstliche intelligenz', 'intelligence artificielle', '生成ai'],
  nba: ['nba', 'basketball', 'lebron', 'lakers', 'celtics', 'warriors', 'curry', 'playoffs', 'knicks', 'bucks', 'giannis', 'jokic'],
  nfl: ['nfl', 'super ?bowl', 'touchdown', 'quarterback', 'qb\\b', 'patriots', 'chiefs', 'cowboys', 'packers', 'eagles', 'mahomes', 'brady', 'fantasy football'],
  soccer: ['soccer', 'premier league', 'football', 'goal', 'arsenal', 'liverpool', 'chelsea', 'man (utd|united|city)', 'messi', 'ronaldo', 'champions league', 'fußball', 'bundesliga', 'fútbol', 'futebol', 'calcio', 'serie a', 'la liga', 'サッカー'],
  baseball: ['baseball', 'mlb', 'yankees', 'dodgers', 'red sox', 'home run', 'pitcher', 'inning', 'world series', 'ohtani', '野球', 'プロ野球', '大谷'],
  cricket: ['cricket', 'ipl', 'test match', 'wicket', 'bcci', 'kohli', 'odi\\b', 't20', 'ashes', 'innings', 'batsman', 'bowler'],
  kpop: ['k-?pop', 'bts', 'blackpink', 'twice', 'stray kids', 'exo\\b', 'seventeen', 'newjeans', 'idol', 'comeback', 'army\\b', 'kpop', '케이팝', '아이돌'],
  starwars: ['star wars', 'jedi', 'sith', 'mandalorian', 'skywalker', 'darth', 'vader', 'yoda', 'grogu', 'lucasfilm', 'andor', 'lightsaber'],
  marvel: ['marvel', 'mcu', 'avengers', 'spider-?man', 'iron man', 'thor', 'loki', 'wakanda', 'captain america', 'deadpool', 'x-men', 'thanos'],
  climate: ['climate', 'global warming', 'carbon', 'emission', 'fossil fuel', 'heatwave', 'net zero', 'renewable', 'klima', 'climat', 'clima', '気候'],
  diet: ['diet', 'weight loss', 'lose weight', 'calorie', 'keto', 'fasting', 'lbs', 'pounds', 'cico', 'ozempic', 'macros', 'abnehmen'],
  knitting: ['knit', 'crochet', 'yarn', 'stitch', 'sock', 'sweater', 'wool', 'pattern', 'stricken', 'tricot', 'punto', 'amigurumi'],
  nintendo: ['nintendo', 'switch', 'mario', 'zelda', 'pokemon', 'pokémon', 'animal crossing', 'splatoon', 'kirby', 'metroid', '任天堂', 'ポケモン'],
  apple: ['apple', 'iphone', 'ipad', 'macbook', 'mac\\b', 'macos', 'ios\\b', 'airpods', 'apple watch', 'vision pro', 'tim cook'],
  mentalhealth: ['mental health', 'depress', 'anxiety', 'therap', 'burnout', 'ptsd', 'adhd', 'panic attack', 'suicid', 'self-care', 'psycholog', 'bipolar'],
  guns: ['gun', 'shooting', 'shooter', 'firearm', 'rifle', 'nra\\b', 'second amendment', '2a\\b', 'mass shooting', 'shot dead', 'ar-15'],
  pets: ['cat\\b', 'cats', 'kitten', 'dog\\b', 'dogs', 'puppy', 'pupper', 'caturday', 'pet\\b', 'pets', 'katze', 'hund', 'chat\\b', 'gato', 'perro', 'gatto', 'cane\\b', '猫', '犬'],
  programming: ['programming', 'code', 'coding', 'developer', 'python', 'javascript', 'rust\\b', 'typescript', 'compiler', 'github', 'bug\\b', 'api\\b', 'function', 'software engineer'],
  wrestling: ['wwe', 'wrestl', 'aew', 'raw\\b', 'smackdown', 'wrestlemania', 'royal rumble', 'summerslam', 'cena', 'roman reigns'],
  musk: ['elon', 'musk', 'tesla', 'spacex', 'twitter ceo', '\\bx\\.com', 'doge\\b', 'neuralink'],
  swift: ['taylor swift', 'swift', 'swifties', 'eras tour', 'taylor', 'travis kelce'],
  trump: ['trump', 'maga', 'donald', 'potus', 'white house', 'mar-a-lago'],
  biden: ['biden', 'joe biden', 'president biden', 'kamala', 'harris', 'white house', 'potus'],
  bts: ['bts', 'bangtan', 'army\\b', 'jungkook', 'jimin', 'taehyung', '\\bv\\b', 'suga', 'jin\\b', 'rm\\b', 'j-hope', 'hybe'],
  royals: ['royal', 'queen', 'king charles', 'prince', 'princess', 'meghan', 'harry', 'kate', 'william', 'buckingham', 'monarchy'],
  ukraine: ['ukrain', 'kyiv', 'kiev', 'zelensk', 'putin', 'russia', 'kremlin', 'donbas', 'crimea', 'ukraine', 'ukrainekrieg', 'ウクライナ'],
  uselection: ['election', 'vote', 'voting', 'ballot', 'primary', 'midterm', 'campaign', 'electoral', 'polls?\\b', 'swing state', 'biden', 'trump', 'harris'],
  gaza: ['gaza', 'israel', 'hamas', 'palestin', 'idf\\b', 'netanyahu', 'west bank', 'ceasefire', 'hostage', 'genocide', 'rafah'],
  covid: ['covid', 'coronavirus', 'pandemic', 'vaccin', 'lockdown', 'mask', 'quarantine', 'sars-cov', 'omicron', 'booster', 'corona'],
  layoffs: ['layoff', 'laid off', 'job cuts', 'redundan', 'fired', 'furlough', 'unemploy', 'cutting jobs', 'restructur', 'lost my job', 'entlass'],
  ukpolitics: ['tory', 'tories', 'labour', 'starmer', 'sunak', 'boris', 'johnson', 'brexit', 'westminster', 'reform uk', 'farage', 'downing street', 'mps?\\b', 'parliament', 'uk government'],
  ragebait: ['outrage', 'disgusting', 'idiot', 'stupid', 'unpopular opinion', 'hot take', 'fight me', 'how dare', 'furious', 'infuriat', 'triggered', 'ratio'],
  selfpromo: ['check out my', 'my new', 'subscribe', 'follow me', 'link in bio', 'my channel', 'my shop', 'my book', 'i made', 'new video', 'etsy', 'patreon', 'commission', 'available now', 'pre-?order'],
  giveaways: ['giveaway', 'win a', 'to enter', 'retweet to win', 'rt to win', 'chance to win', 'free', 'prize', 'contest', 'raffle', 'winner'],
  doom: ['doom', 'we.?re (all )?(screwed|doomed|fucked)', 'collapse', 'end of the world', 'hopeless', 'no future', 'apocalyp', 'everything is terrible', 'it.?s over', 'dystopi'],
  ads: ['sponsored', 'ad\\b', 'promo', 'discount', 'sale', 'coupon', 'deal', 'buy now', 'shop now', '% off', 'use code', 'limited time', 'order now'],
  sad: ['passed away', 'died', 'death', 'rip\\b', 'tragic', 'killed', 'mourn', 'heartbreak', 'condolence', 'devastat', 'funeral', 'rest in peace'],
  tvspoilers: ['spoiler', 'episode', 'season finale', 'finale', 'last night.?s episode', 'season \\d', 'killed off', 'the ending', 'plot twist', 'game of thrones', 'house of the dragon', 'the boys', 'stranger things'],
  scores: ['score', 'won \\d', 'beat', 'final score', 'win over', '\\d+-\\d+', 'full time', 'ft:', 'defeat', 'victory', 'result', 'match report'],
  de_fussball: ['fußball', 'fussball', 'bundesliga', 'tor\\b', 'bayern', 'bvb', 'dortmund', 'spiel', 'dfb', 'football', 'soccer', 'trainer', 'elfmeter', 'saison'],
  de_politik: ['politik', 'afd', 'cdu', 'spd', 'grüne', 'fdp', 'bundestag', 'regierung', 'merz', 'kanzler', 'wahl', 'minister', 'partei', 'politics'],
  fr_cuisine: ['cuisine', 'recette', 'cuisiner', 'plat\\b', 'repas', 'dîner', 'déjeuner', 'gâteau', 'pâtes', 'légume', 'fromage', 'miam', 'cooking', 'recipe'],
  fr_musique: ['musique', 'chanson', 'album', 'concert', 'groupe', 'chanteu', 'guitare', 'écoute', 'music', 'song', 'nowplaying'],
  es_politica: ['política', 'politica', 'gobierno', 'presidente', 'elecciones', 'pp\\b', 'psoe', 'vox\\b', 'sánchez', 'congreso', 'partido', 'sheinbaum', 'milei', 'politics'],
  es_futbol: ['fútbol', 'futbol', 'liga', 'gol\\b', 'goles', 'partido', 'real madrid', 'barça', 'barcelona', 'atlético', 'selección', 'soccer', 'football'],
  pt_futebol: ['futebol', 'gol\\b', 'jogo', 'campeonato', 'flamengo', 'palmeiras', 'corinthians', 'são paulo', 'seleção', 'brasileirão', 'time\\b', 'benfica', 'porto'],
  it_cucina: ['cucina', 'ricetta', 'cucinare', 'pasta', 'pranzo', 'cena\\b', 'piatto', 'sugo', 'pizza', 'dolce', 'forno', 'cooking', 'recipe'],
  ja_ryori: ['料理', 'レシピ', 'ごはん', 'ご飯', '夕飯', '晩ご飯', '昼ごはん', '弁当', '作った', '美味し', 'おいしい', '食べ', 'cooking'],
  ja_yakyu: ['野球', 'プロ野球', '甲子園', '巨人', '阪神', 'ホームラン', '投手', '打者', '大谷', 'ドジャース', 'mlb', 'baseball', '試合'],
  ja_anime: ['アニメ', 'anime', '声優', '話\\b', '第\\d+話', '推し', 'マンガ', '漫画', '劇場版', 'ガンダム', '鬼滅', 'ワンピース', '呪術']
}

/** mulberry32, so pools are reproducible. */
function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
const hash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261)

const CJK = /[぀-ヿ㐀-鿿가-힯]/
const termRe = (t) => new RegExp(CJK.test(t) ? t : `(?<![\\p{L}\\p{N}])${t}`, 'giu')

/** BM25 over term matches rather than tokens, so phrases, prefixes and
 *  unsegmented Japanese all score the same way. */
function keywordScores(docs, terms) {
  const res = terms.map(termRe)
  const N = docs.length
  const avg = docs.reduce((s, d) => s + d.length, 0) / N
  const tf = res.map((re) => docs.map((d) => (d.match(re) ?? []).length))
  const idf = tf.map((col) => { const df = col.filter(Boolean).length; return Math.log(1 + (N - df + 0.5) / (df + 0.5)) })
  const k1 = 1.2, b = 0.75
  return docs.map((d, i) => res.reduce((s, _, j) => {
    const f = tf[j][i]
    return f ? s + idf[j] * f * (k1 + 1) / (f + k1 * (1 - b + b * d.length / avg)) : s
  }, 0))
}

const corpora = {}
for (const p of PLATFORMS) corpora[p] = JSON.parse(await readFile(new URL(`${p}.json`, CORPUS), 'utf8'))
const docs = PLATFORMS.flatMap((p) => corpora[p].map((r, idx) => ({ p, idx, text: r.text })))

const E = await loadDump(SLUG)
const Q = await queryVectors(E, SLUG)

const pools = []
QUERIES.forEach((q, qi) => {
  const seen = new Set(), items = []
  const add = (d, src) => { const k = `${d.p}:${d.idx}`; if (!seen.has(k)) { seen.add(k); items.push({ platform: d.p, idx: d.idx, src }) } }

  const emb = docs.map((d) => margin(E, Q, qi, d.p, d.idx))
  ;[...docs.keys()].sort((a, b) => emb[b] - emb[a]).slice(0, N_EMB).forEach((i) => add(docs[i], 'emb'))

  const kw = keywordScores(docs.map((d) => d.text), TERMS[q.id] ?? [q.text])
  ;[...docs.keys()].filter((i) => kw[i] > 0).sort((a, b) => kw[b] - kw[a]).slice(0, N_KW).forEach((i) => add(docs[i], 'kw'))

  // English queries draw a third of the random slice from the multilingual set.
  const r = rng(hash(q.id))
  const ml = docs.filter((d) => d.p === 'multilingual'), en = docs.filter((d) => d.p !== 'multilingual')
  const draws = q.lang ? [[ml, N_RAND]] : [[en, Math.round(N_RAND * 2 / 3)], [ml, N_RAND - Math.round(N_RAND * 2 / 3)]]
  for (const [src, n] of draws) {
    let got = 0
    while (got < n) { const d = src[Math.floor(r() * src.length)]; if (!seen.has(`${d.p}:${d.idx}`)) { add(d, 'rand'); got++ } }
  }
  pools.push({ query_id: q.id, items })
})

await mkdir(OUT, { recursive: true })
await writeFile(new URL('pools.json', OUT), JSON.stringify(pools))
console.log(pools.map((p) => `${p.query_id}:${p.items.length}`).join(' '))
console.log('total', pools.reduce((s, p) => s + p.items.length, 0))
