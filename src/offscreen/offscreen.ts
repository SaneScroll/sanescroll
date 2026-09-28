import { Classifier } from '../engine/classifier.js'
import type { Category, ClassifyResult, Feedback } from '../shared/types.js'
import type { EngineState } from '../shared/messages.js'

/**
 * The only long-lived context with full WASM/WebGPU access. The service worker
 * is terminated on idle, so nothing expensive to construct -- a loaded model, a
 * warm inference session -- can live there.
 */
const classifier = new Classifier()
let loading: Promise<void> | null = null
let state: EngineState = 'idle'
let detail = ''

async function ensureLoaded(): Promise<void> {
  if (!loading) {
    state = 'loading'
    loading = classifier
      .load(chrome.runtime.getURL('models/'))
      .then(() => { state = 'ready' })
      .catch((e: unknown) => {
        state = 'error'
        detail = e instanceof Error ? e.message : String(e)
        throw e
      })
  }
  await loading
}

type Req =
  | { target: 'offscreen'; kind: 'setCategories'; categories: Category[]; feedback?: Feedback }
  | { target: 'offscreen'; kind: 'classify'; posts: { key: string; text: string }[]; platform?: string }
  | { target: 'offscreen'; kind: 'status' }

chrome.runtime.onMessage.addListener((msg: Req, _sender, respond) => {
  if (msg?.target !== 'offscreen') return false
  // Answered without loading anything: the popup asks this on every open, and
  // waiting on the model would make an idle browser load it for nothing.
  if (msg.kind === 'status') {
    respond({ ok: true, state, detail })
    return true
  }
  ;(async () => {
    try {
      await ensureLoaded()
      if (msg.kind === 'setCategories') {
        await classifier.setCategories(msg.categories, msg.feedback)
        respond({ ok: true })
        return
      }
      const results: ClassifyResult[] = await classifier.classify(msg.posts, msg.platform)
      respond({ ok: true, results })
    } catch (e) {
      respond({ ok: false, error: e instanceof Error ? e.message : String(e) })
    }
  })()
  return true
})
