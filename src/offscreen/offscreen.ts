import { Classifier } from '../engine/classifier.js'
import { LlmEngine } from '../engine/llm.js'
import { Router } from '../engine/router.js'
import type { EngineStatus, ToOffscreen } from '../shared/messages.js'
import type { EngineSettings } from '../shared/types.js'

/**
 * The only long-lived context with full WASM/WebGPU access. The service worker
 * is terminated on idle, so nothing expensive to construct -- a loaded model, a
 * warm inference session, a verdict cache -- can live there.
 */
const local = new Classifier(chrome.runtime.getURL('models/'))
const router = new Router()
router.use(local)
let llm: LlmEngine | null = null
let backend: EngineSettings['backend'] = 'local'
let configured = ''

function configure(engine: EngineSettings, apiKey: string | undefined): void {
  const sig = JSON.stringify([engine.backend, engine.llm.baseUrl, engine.llm.model, apiKey ?? ''])
  if (sig === configured) return
  configured = sig
  backend = engine.backend
  llm = engine.backend === 'llm' ? new LlmEngine({ ...engine.llm, ...(apiKey ? { apiKey } : {}) }) : null
  router.use(llm ?? local)
}

function status(): EngineStatus {
  const engine = llm ?? local
  return { ...engine.status(), backend, remote: engine.remote, ...(llm ? { usage: { ...llm.usage } } : {}) }
}

chrome.runtime.onMessage.addListener((msg: { target?: string } & ToOffscreen, _sender, respond) => {
  if (msg?.target !== 'offscreen') return false
  // Answered without loading anything: the popup asks this on every open, and
  // waiting on the model would make an idle browser load it for nothing.
  if (msg.kind === 'status') {
    respond({ ok: true, ...status() })
    return true
  }
  ;(async () => {
    try {
      if (msg.kind === 'check') {
        const start = performance.now()
        if (llm) { respond({ ok: true, check: await llm.check() }); return }
        await local.load()
        respond({ ok: true, check: { ok: true, detail: '', ms: Math.round(performance.now() - start) } })
        return
      }
      if (msg.kind === 'setCategories') {
        configure(msg.engine, msg.apiKey)
        await router.setCategories(msg.categories, msg.feedback ?? {})
        respond({ ok: true })
        return
      }
      if (msg.kind === 'preview') {
        respond({ ok: true, results: await router.preview(msg.posts, msg.category, msg.platform) })
        return
      }
      respond({ ok: true, results: await router.classify(msg.posts, msg.platform) })
    } catch (e) {
      respond({ ok: false, error: e instanceof Error ? e.message : String(e) })
    }
  })()
  return true
})
