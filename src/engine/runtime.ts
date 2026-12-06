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
    // Threads need SharedArrayBuffer, so crossOriginIsolated, which an
    // extension page only gets with cross_origin_embedder_policy and
    // cross_origin_opener_policy in the manifest. Without them ORT falls back
    // to one thread anyway after a failed probe; asking for one skips it.
    // gte-small q8 embeds a batch of 8 in tens of ms on one thread, so the
    // gain would not repay the isolation's breakage risk. WebGPU is left off
    // for the same reason: Brave disables it by default.
    wasm.numThreads = 1
  }
}
