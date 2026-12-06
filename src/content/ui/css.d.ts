/** Stylesheets imported as text, for a shadow root (build.mjs loads `.css`
 *  as text). */
declare module '*.css' {
  const text: string
  export default text
}
