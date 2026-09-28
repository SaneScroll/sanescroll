/**
 * The nineteen classes cardiffnlp/tweet_topic_multi annotates, phrased the way
 * a person would type them into the filter, and mapped onto whatever each
 * platform offers as a label: a subreddit, a hashtag, a curated feed, a search.
 *
 * Twitter is the only source whose labels a person assigned; everywhere else a
 * community name stands in for one. The report keeps the two apart.
 */
export const TOPICS = [
  { id: 'sports',     type: 'sports',                 tweet: 'sports',                  mastodon: ['football', 'soccer', 'nba'],        bsky: 'football',    hn: 'sports' },
  { id: 'gaming',     type: 'gaming',                 tweet: 'gaming',                  mastodon: ['gaming', 'videogames'],             bsky: 'gaming',      hn: 'video games' },
  { id: 'music',      type: 'music',                  tweet: 'music',                   mastodon: ['music', 'nowplaying'],              bsky: 'music',       hn: 'music' },
  { id: 'food',       type: 'food and cooking',       tweet: 'food_&_dining',           mastodon: ['food', 'cooking', 'baking'],        bsky: 'food',        hn: 'cooking' },
  { id: 'fitness',    type: 'fitness and health',     tweet: 'fitness_&_health',        mastodon: ['fitness', 'running'],               bsky: 'fitness',     hn: 'fitness' },
  { id: 'film',       type: 'film and television',    tweet: 'film_tv_&_video',         mastodon: ['movies', 'film', 'tv'],             bsky: 'movies',      hn: 'movies' },
  { id: 'tech',       type: 'technology',             tweet: 'science_&_technology',    mastodon: ['technology', 'programming', 'ai'],  bsky: 'tech',        hn: 'programming' },
  { id: 'politics',   type: 'politics',               tweet: 'news_&_social_concern',   mastodon: ['politics', 'news'],                 bsky: 'politics',    hn: 'politics' },
  { id: 'fashion',    type: 'fashion and style',      tweet: 'fashion_&_style',         mastodon: ['fashion', 'style'],                 bsky: 'fashion',     hn: 'fashion' },
  { id: 'travel',     type: 'travel',                 tweet: 'travel_&_adventure',      mastodon: ['travel', 'photography'],            bsky: 'travel',      hn: 'travel' },
  { id: 'art',        type: 'art and culture',        tweet: 'arts_&_culture',          mastodon: ['art', 'mastoart'],                  bsky: 'art',         hn: 'art' },
  { id: 'business',   type: 'business and startups',  tweet: 'business_&_entrepreneurs', mastodon: ['business', 'startup'],             bsky: 'business',    hn: 'startup' },
  { id: 'celebrity',  type: 'celebrity gossip',       tweet: 'celebrity_&_pop_culture', mastodon: ['celebrity', 'popculture'],          bsky: 'celebrity',   hn: 'celebrity' },
  { id: 'dailylife',  type: 'everyday life',          tweet: 'diaries_&_daily_life',    mastodon: ['introduction', 'caturday'],         bsky: 'daily',       hn: 'daily life' },
  { id: 'family',     type: 'family and parenting',   tweet: 'family',                  mastodon: ['parenting', 'family'],              bsky: 'parenting',   hn: 'parenting' },
  { id: 'learning',   type: 'learning and education', tweet: 'learning_&_educational',  mastodon: ['education', 'learning'],            bsky: 'education',   hn: 'education' },
  { id: 'hobbies',    type: 'hobbies and crafts',     tweet: 'other_hobbies',           mastodon: ['crafts', 'gardening', 'knitting'],  bsky: 'crafts',      hn: 'woodworking' },
  { id: 'relations',  type: 'dating and relationships', tweet: 'relationships',         mastodon: ['relationships', 'dating'],          bsky: 'dating',      hn: 'dating' },
  { id: 'students',   type: 'student life',           tweet: 'youth_&_student_life',    mastodon: ['student', 'university'],            bsky: 'college',     hn: 'college' }
]

export const BY_ID = new Map(TOPICS.map((t) => [t.id, t]))
