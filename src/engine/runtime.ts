import { env } from '@huggingface/transformers'

/**
 * Pins transformers.js to the packaged weights and the packaged ONNX runtime.
 *
 * This is global process state, not per-model, and every model must be loaded
 * behind it. Leaving it to whichever model happened to load first once sent a
 * second model to fetch the runtime from a CDN -- blocked by the extension
 * CSP, caught, and reported as an unrelated "model unavailable".
 */
let configured = false

export function configureRuntime(modelRoot: string): void {
  if (configured) return
  configured = true
  // No network, ever: weights are packaged, and a CDN fetch would reveal which
  // categories the user filters on.
  env.allowRemoteModels = false
  env.allowLocalModels = true
  env.localModelPath = modelRoot
  const wasm = env.backends.onnx.wasm
  if (wasm) {
    wasm.wasmPaths = modelRoot.replace(/models\/$/, 'ort/')
    wasm.numThreads = 1
  }
}
