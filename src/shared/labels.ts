/** What a sensitivity value means, in the words the reader picks it by. */
export function strictness(v: number): string {
  return v <= 20 ? 'Strict: only clear matches'
    : v <= 45 ? 'Careful: few false alarms'
    : v <= 70 ? 'Balanced'
    : v <= 90 ? 'Broad: catches more, some misfires'
    : 'Aggressive: anything related'
}
