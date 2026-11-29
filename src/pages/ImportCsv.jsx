import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { REQUIRED, TEMPLATE, check, parseCsv } from '../lib/csv'

export default function ImportCsv() {
  const [file, setFile] = useState('')
  const [rows, setRows] = useState([])
  const [errors, setErrors] = useState([])
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)

  async function pick(e) {
    const f = e.target.files[0]
    if (!f) return
    setFile(f.name); setOut(''); setRows([])
    const table = parseCsv(await f.text())
    const head = (table[0] || []).map((h) => h.trim().toLowerCase())
    const missing = REQUIRED.filter((c) => !head.includes(c))
    if (missing.length) return setErrors([`Missing columns: ${missing.join(', ')}`])
    const good = [], bad = []
    table.slice(1).forEach((r, n) => {
      const o = Object.fromEntries(head.map((h, k) => [h, (r[k] || '').trim()]))
      const problem = check(o)
      if (problem) bad.push(`Row ${n + 2}: ${problem}`); else good.push(o)
    })
    setRows(good); setErrors(bad)
  }

  async function run() {
    setBusy(true)
    let inserted = 0, skipped = 0
    for (let i = 0; i < rows.length; i += 100) {
      const { data, error } = await supabase.rpc('admin_import_questions', { p_rows: rows.slice(i, i + 100), p_file: file })
      if (error) { setOut(`Stopped: ${error.message}. ${inserted} imported before the error.`); return setBusy(false) }
      inserted += data.inserted; skipped += data.skipped
    }
    setOut(`Imported ${inserted} questions. Skipped ${skipped} duplicates. Topic lesson notes were also saved. Questions are waiting in the review queue.`)
    setRows([]); setBusy(false)
  }

  function template() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }))
    a.download = 'questions-template.csv'; a.click()
  }

  return (
    <div className="card grid gap-3">
      <h3 className="text-xl">Import questions from CSV</h3>
      <p>Question columns: subject, class_level, term, topic, question, option_a to option_d, correct (A to D), explanation and status. For the lesson shown before a quiz, add optional topic_summary, learning_objectives and key_points. Separate multiple objectives or key points with a | character. You may repeat the same topic notes on every question row. Optional image_url and image_alt still apply to question pictures. Maths works with $...$.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-ghost" onClick={template}>Download template</button>
        <input type="file" accept=".csv,text/csv" onChange={pick} className="field" style={{ width: 'auto' }} aria-label="CSV file" />
      </div>
      {file && <p><b>{rows.length}</b> valid rows{errors.length > 0 && <>, <b>{errors.length}</b> with problems</>}.</p>}
      {errors.length > 0 && (
        <ul role="alert" style={{ color: 'var(--color-margin)' }}>
          {errors.slice(0, 20).map((e) => <li key={e}>{e}</li>)}
          {errors.length > 20 && <li>â€¦and {errors.length - 20} more</li>}
        </ul>
      )}
      {rows.length > 0 && <button className="btn" disabled={busy} onClick={run}>Import {rows.length} questions</button>}
      {out && <p role="status">{out}</p>}
    </div>
  )
}

