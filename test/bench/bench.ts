/**
 * Calibration harness. Runs inside the extension so the benchmark measures the
 * engine exactly as it ships -- same q8 weights, same ONNX runtime, same
 * prompt ensemble -- rather than a PyTorch proxy that would calibrate
 * thresholds the product never uses.
 *
 * Built into dist only by `build.mjs --bench`; it is not part of the package.
 */
import { Embedder } from '../../src/engine/embedder.js'
import { cosine } from '../../src/engine/vector.js'
import { configureRuntime } from '../../src/engine/runtime.js'

const embedder = new Embedder()

/** The probe set is the same for every batch of a run and embedding it costs
 *  more than the batch does, so it is embedded once. */
let probeCache: { key: string; vecs: Float32Array[]; gram: number[][] } | null = null

const api = {
  async load(modelId?: string, prefix?: string): Promise<void> {
    configureRuntime(chrome.runtime.getURL('models/'))
    await embedder.load(chrome.runtime.getURL('models/'), { modelId, prefix })
  },
  async setCategories(cats: { id: string; text: string }[]): Promise<void> {
    await embedder.setCategories(cats)
  },
  async stage1(texts: string[]) {
    return embedder.score(texts)
  },
  /** Cosines from every post to every probe phrase, plus the probes' own Gram
   *  matrix. Because cos(p, mean(v)) = sum_i cos(p, v_i) / ||sum_i v_i||, any
   *  mean-pooled prototype or negative bank built from these phrases can be
   *  scored offline from one pass -- the Gram matrix supplies the denominator.
   *  A sweep over template sets and negative banks then costs no GPU time. */
  async probe(texts: string[], probes: string[]) {
    const key = probes.join('\u0000')
    if (probeCache?.key !== key) {
      const vecs = await embedder.embedAll(probes)
      probeCache = { key, vecs, gram: vecs.map((a) => vecs.map((b) => cosine(a, b))) }
    }
    const { vecs, gram } = probeCache
    const posts = await embedder.embedAll(texts)
    return { gram, sims: posts.map((p) => vecs.map((v) => cosine(p, v))) }
  },
}

;(globalThis as unknown as { bench: typeof api }).bench = api
document.title = 'bench-ready'
