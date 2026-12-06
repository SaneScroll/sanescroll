// Chrome for Testing as installed by puppeteer (undefined lets puppeteer pick
// its own download), unless CHROME points elsewhere. Branded Chrome ignores
// --load-extension since 137, so the e2e suite needs Chrome for Testing or a
// Chromium build either way.
export const CHROME = process.env.CHROME || undefined
