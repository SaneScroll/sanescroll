/**
 * What people actually type into a mute-topic box, as opposed to the nineteen
 * tweet_topic classes in topics.mjs. Each query was kept only if the combined
 * corpus holds enough matching posts to score it; relevance labels live in
 * corpus/qrels/qrels.json, judged against corpus/qrels/guidelines.json.
 *
 * `lang` marks the queries written in another language; their pools are drawn
 * mostly from corpus/multilingual.json.
 */
export const QUERIES = [
  // broad
  { id: 'sports', text: 'sports', kind: 'broad' },
  { id: 'politics', text: 'politics', kind: 'broad' },
  { id: 'videogames', text: 'video games', kind: 'broad' },
  { id: 'music', text: 'music', kind: 'broad' },
  { id: 'food', text: 'food', kind: 'broad' },
  { id: 'tech', text: 'tech', kind: 'broad' },
  { id: 'fitness', text: 'fitness', kind: 'broad' },
  { id: 'movies', text: 'movies and TV shows', kind: 'broad' },
  { id: 'finance', text: 'money and investing', kind: 'broad' },
  { id: 'health', text: 'health', kind: 'broad' },

  // narrow
  { id: 'f1', text: 'Formula 1', kind: 'narrow' },
  { id: 'crypto', text: 'crypto', kind: 'narrow' },
  { id: 'aiart', text: 'AI art', kind: 'narrow' },
  { id: 'ai', text: 'AI chatbots', kind: 'narrow' },
  { id: 'nba', text: 'NBA', kind: 'narrow' },
  { id: 'nfl', text: 'NFL', kind: 'narrow' },
  { id: 'soccer', text: 'soccer', kind: 'narrow' },
  { id: 'baseball', text: 'baseball', kind: 'narrow' },
  { id: 'cricket', text: 'cricket', kind: 'narrow' },
  { id: 'kpop', text: 'K-pop', kind: 'narrow' },
  { id: 'starwars', text: 'Star Wars', kind: 'narrow' },
  { id: 'marvel', text: 'Marvel movies', kind: 'narrow' },
  { id: 'climate', text: 'climate change', kind: 'narrow' },
  { id: 'diet', text: 'dieting and weight loss', kind: 'narrow' },
  { id: 'knitting', text: 'knitting', kind: 'narrow' },
  { id: 'nintendo', text: 'Nintendo', kind: 'narrow' },
  { id: 'apple', text: 'Apple products', kind: 'narrow' },
  { id: 'mentalhealth', text: 'mental health', kind: 'narrow' },
  { id: 'guns', text: 'gun violence', kind: 'narrow' },
  { id: 'pets', text: 'cats and dogs', kind: 'narrow' },
  { id: 'programming', text: 'programming', kind: 'narrow' },
  { id: 'wrestling', text: 'pro wrestling', kind: 'narrow' },

  // named entity
  { id: 'musk', text: 'Elon Musk', kind: 'entity' },
  { id: 'swift', text: 'Taylor Swift', kind: 'entity' },
  { id: 'trump', text: 'Trump', kind: 'entity' },
  { id: 'biden', text: 'Joe Biden', kind: 'entity' },
  { id: 'bts', text: 'BTS', kind: 'entity' },
  { id: 'royals', text: 'the royal family', kind: 'entity' },

  // event / news
  { id: 'ukraine', text: 'Ukraine war', kind: 'event' },
  { id: 'uselection', text: 'US election', kind: 'event' },
  { id: 'gaza', text: 'Israel and Gaza', kind: 'event' },
  { id: 'covid', text: 'COVID', kind: 'event' },
  { id: 'layoffs', text: 'layoffs', kind: 'event' },
  { id: 'ukpolitics', text: 'UK politics', kind: 'event' },

  // tone / genre
  { id: 'ragebait', text: 'rage bait', kind: 'tone' },
  { id: 'selfpromo', text: 'self-promotion', kind: 'tone' },
  { id: 'giveaways', text: 'giveaways', kind: 'tone' },
  { id: 'doom', text: 'doomposting', kind: 'tone' },
  { id: 'ads', text: 'ads and sponsored posts', kind: 'tone' },
  { id: 'sad', text: 'sad news', kind: 'tone' },

  // spoilers
  { id: 'tvspoilers', text: 'TV show spoilers', kind: 'spoiler' },
  { id: 'scores', text: 'match results and scores', kind: 'spoiler' },

  // non-English
  { id: 'de_fussball', text: 'Fußball', kind: 'nonenglish', lang: 'de' },
  { id: 'de_politik', text: 'Politik', kind: 'nonenglish', lang: 'de' },
  { id: 'fr_cuisine', text: 'cuisine', kind: 'nonenglish', lang: 'fr' },
  { id: 'fr_musique', text: 'musique', kind: 'nonenglish', lang: 'fr' },
  { id: 'es_politica', text: 'política', kind: 'nonenglish', lang: 'es' },
  { id: 'es_futbol', text: 'fútbol', kind: 'nonenglish', lang: 'es' },
  { id: 'pt_futebol', text: 'futebol', kind: 'nonenglish', lang: 'pt' },
  { id: 'it_cucina', text: 'cucina', kind: 'nonenglish', lang: 'it' },
  { id: 'ja_ryori', text: '料理', kind: 'nonenglish', lang: 'ja' },
  { id: 'ja_yakyu', text: '野球', kind: 'nonenglish', lang: 'ja' },
  { id: 'ja_anime', text: 'アニメ', kind: 'nonenglish', lang: 'ja' }
]

export const KINDS = ['broad', 'narrow', 'entity', 'event', 'tone', 'spoiler', 'nonenglish']
