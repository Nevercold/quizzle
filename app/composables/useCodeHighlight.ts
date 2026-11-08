import type { HighlighterCore } from 'shiki/core'

// Syntax highlighting for the projector. Loaded lazily on first use, with only the languages
// Quizzle offers and the JavaScript regex engine (no WASM), so it never ends up in the phone bundle.
let highlighter: Promise<HighlighterCore> | undefined

function loadHighlighter() {
  highlighter ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript'),
    ])
    return createHighlighterCore({
      engine: createJavaScriptRegexEngine(),
      themes: [import('shiki/themes/github-dark.mjs')],
      langs: [
        import('shiki/langs/sql.mjs'),
        import('shiki/langs/html.mjs'),
        import('shiki/langs/css.mjs'),
        import('shiki/langs/javascript.mjs'),
        import('shiki/langs/typescript.mjs'),
        import('shiki/langs/json.mjs'),
        import('shiki/langs/php.mjs'),
        import('shiki/langs/python.mjs'),
        import('shiki/langs/bash.mjs'),
      ],
    })
  })()
  return highlighter
}

/** Highlighted HTML for `code`, or null while loading / for plain text (render the raw code then). */
export function useCodeHighlight(code: () => string | null | undefined, lang: () => string | null | undefined) {
  const html = ref<string | null>(null)

  watch([code, lang], async ([c, l]) => {
    html.value = null
    if (!c || !l || l === 'plaintext' || import.meta.server) return
    try {
      const h = await loadHighlighter()
      // Shiki escapes the code itself, so the result is safe to render with v-html
      if (c === code()) html.value = h.codeToHtml(c, { lang: l, theme: 'github-dark' })
    }
    catch {
      html.value = null
    }
  }, { immediate: true })

  return html
}
