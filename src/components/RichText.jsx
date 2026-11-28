import { useEffect, useMemo, useState } from 'react'

// Text with maths: $x^2$ inline, $$...$$ display, \$ for a literal dollar sign.
function findClose(t, from, display) {
  for (let j = from; j < t.length; j++) {
    if (t[j] === '\\') { j++; continue }
    if (display ? t.startsWith('$$', j) : t[j] === '$') return j
  }
  return -1
}
function parse(t) {
  const out = []; let buf = '', i = 0
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = '' } }
  while (i < t.length) {
    const c = t[i]
    if (c === '\\' && t[i + 1] === '$') { buf += '$'; i += 2; continue }
    if (c === '$') {
      const display = t[i + 1] === '$', open = display ? 2 : 1
      const close = findClose(t, i + open, display)
      if (close > i + open) { flush(); out.push({ t: 'math', v: t.slice(i + open, close), display }); i = close + open; continue }
    }
    buf += c; i++
  }
  flush()
  return out
}

// KaTeX is only downloaded when a question actually contains maths.
let katexP
const loadKatex = () => (katexP ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([m]) => m.default))

export default function RichText({ text = '' }) {
  const parts = useMemo(() => parse(String(text)), [text])
  const hasMath = parts.some((p) => p.t === 'math')
  const [katex, setKatex] = useState(null)
  useEffect(() => { if (hasMath) loadKatex().then(setKatex) }, [hasMath])
  const nodes = useMemo(() => parts.map((p) => {
    if (p.t === 'text') return { text: p.v }
    if (!katex) return { text: p.v }
    return { html: katex.renderToString(p.v, { throwOnError: false, displayMode: p.display }) }
  }), [parts, katex])
  return (
    <span className="rich">
      {nodes.map((n, i) => n.html ? <span key={i} dangerouslySetInnerHTML={{ __html: n.html }} /> : <span key={i}>{n.text}</span>)}
    </span>
  )
}
