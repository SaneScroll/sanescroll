/**
 * Maps a 0-100 sensitivity slider onto a decision threshold on the margin
 * between the category prototype and the mean generic negative.
 *
 * Fitted on 12962 posts x 19 categories from all six supported platforms
 * (twitter, reddit, bluesky, youtube, mastodon, hacker news), on half the
 * corpus and reported on the other half. Each knot is a precision target
 * rather than a round number, so moving the slider trades precision for recall
 * along a measured curve:
 *
 *   s=0   thr 0.089  P 0.92  R 0.12
 *   s=25  thr 0.059  P 0.75  R 0.44
 *   s=50  thr 0.047  P 0.60  R 0.56
 *   s=75  thr 0.039  P 0.46  R 0.63
 *   s=100 thr 0.030  P 0.31  R 0.73
 *
 * One threshold cannot hold precision equal across platforms: at s=50 it runs
 * 0.76 on twitter and 0.41 on youtube. Re-fit these against a benchmark run,
 * never by hand, and re-fit them whenever STAGE1_MODEL, TEMPLATES or
 * NEGATIVE_BANK changes.
 */
export type Knot = readonly [sensitivity: number, threshold: number]

export const MARGIN_KNOTS: readonly Knot[] = [
  [0, 0.089],
  [25, 0.059],
  [50, 0.047],
  [75, 0.039],
  [100, 0.03]
]

/** A headline, a status update and a video comment sit at different distances
 *  from the negative bank, so one threshold delivers a different precision on
 *  each site: 0.76 on twitter against 0.41 on youtube at s=50. These shifts,
 *  fitted per platform on the same corpus, make one slider position mean about
 *  the same thing everywhere. Fit with test/bench/offsets.mjs. */
export const PLATFORM_OFFSETS: Readonly<Record<string, number>> = {
  bluesky: 0.010,
  hackernews: 0.004,
  mastodon: 0.003,
  twitter: -0.013,
  youtube: 0.013,
  reddit: -0.003
}

function interpolate(sensitivity: number, knots: readonly Knot[]): number {
  const s = Math.max(0, Math.min(100, sensitivity))
  let lo = knots[0]!
  let hi = knots[knots.length - 1]!
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i]!
    const b = knots[i + 1]!
    if (s >= a[0] && s <= b[0]) { lo = a; hi = b; break }
  }
  if (hi[0] === lo[0]) return lo[1]
  const t = (s - lo[0]) / (hi[0] - lo[0])
  return lo[1] + t * (hi[1] - lo[1])
}

export function thresholdFor(
  sensitivity: number,
  platform?: string,
  knots: readonly Knot[] = MARGIN_KNOTS
): number {
  return interpolate(sensitivity, knots) + (platform ? (PLATFORM_OFFSETS[platform] ?? 0) : 0)
}

/** The precision measured at each knot: the share of hidden posts that really
 *  were about the category. The options page quotes this, because a share the
 *  reader can check against their own feed is worth more than a number. */
export const PRECISION_KNOTS: readonly Knot[] = [
  [0, 0.92],
  [25, 0.75],
  [50, 0.6],
  [75, 0.46],
  [100, 0.31]
]

export function precisionFor(sensitivity: number): number {
  return interpolate(sensitivity, PRECISION_KNOTS)
}

