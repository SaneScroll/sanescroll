/** Exposes the adapter registry on `window` so tests can run the real adapter
 *  code against captured markup inside a real browser. Not shipped. */
import { ADAPTERS, adapterFor } from './index.js'
;(globalThis as unknown as Record<string, unknown>)['__sift'] = { ADAPTERS, adapterFor }
