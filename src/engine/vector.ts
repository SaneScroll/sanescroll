export function l2normalise(v: Float32Array): Float32Array {
  let sum = 0
  for (let i = 0; i < v.length; i++) sum += v[i]! * v[i]!
  const n = Math.sqrt(sum) || 1
  const out = new Float32Array(v.length)
  for (let i = 0; i < v.length; i++) out[i] = v[i]! / n
  return out
}

/** Inputs are expected pre-normalised, so this is a plain dot product. */
export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) s += a[i]! * b[i]!
  return s
}

export function meanNormalise(vecs: Float32Array[]): Float32Array {
  if (!vecs.length) throw new Error('meanNormalise: no vectors')
  const dim = vecs[0]!.length
  const acc = new Float32Array(dim)
  for (const v of vecs) {
    const u = l2normalise(v)
    for (let i = 0; i < dim; i++) acc[i] = acc[i]! + u[i]!
  }
  for (let i = 0; i < dim; i++) acc[i] = acc[i]! / vecs.length
  return l2normalise(acc)
}
