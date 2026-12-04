import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { REQUIRED, TEMPLATE, check, parseCsv } from '../lib/csv'

export default function ImportCsv() {
  const [file, setFile] = useState('')
  const [rows, setRows] = useState([])
  const [errors, setErrors] = useState([])
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)
  const [preflight, setPreflight] = useState([])

  async function pick(e) {
    const f = e.target.files[0]
    if (!f) return
    setFile(f.name); setOut(''); setRows([]); setPreflight([])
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
    if (good.length) {
      const { data, error } = await supabase.rpc('preview_question_import', { p_rows: good })
      if (error) setErrors((current) => [...current, 'Database preflight: ' + error.message])
      else setPreflight(data || [])
    }
  }

  async function run() {
    setBusy(true)
    let inserted = 0, skipped = 0
    const importRows = rows.filter((_, index) => !preflight[index]?.duplicate)
    skipped = rows.length - importRows.length
    for (let i = 0; i < importRows.length; i += 100) {
      const { data, error } = await supabase.rpc('admin_import_questions', { p_rows: importRows.slice(i, i + 100), p_file: file })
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
      <p>Choose a question_type: single, true_false, multiple_select, fill_blank, numeric, matching, ordering or image_labeling. Use option_a to option_d for choices or prompts. Separate multiple correct IDs and ordered IDs with |. Matching and image-labelling rows use match_a to match_d; image labelling also requires image_url. Fill-in answers use acceptable_answers separated by |, and numeric questions may set numeric_tolerance. Passage columns group comprehension questions.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-ghost" onClick={template}>Download template</button>
        <input type="file" accept=".csv,text/csv" onChange={pick} className="field" style={{ width: 'auto' }} aria-label="CSV file" />
      </div>
      {file && <p><b>{rows.length}</b> valid rows{errors.length > 0 && <>, <b>{errors.length}</b> with problems</>}{preflight.some((x) => x.duplicate) && <>, <b>{preflight.filter((x) => x.duplicate).length}</b> duplicates will be skipped</>}.</p>}
      {errors.length > 0 && (
        <ul role="alert" style={{ color: 'var(--color-margin)' }}>
          {errors.slice(0, 20).map((e) => <li key={e}>{e}</li>)}
          {errors.length > 20 && <li>â€¦and {errors.length - 20} more</li>}
        </ul>
      )}
      {rows.length > 0 && <div className="csv-preview"><h4>Import preview</h4>{rows.slice(0, 10).map((row, index) => { const check = preflight[index];return <div key={index} className={check?.duplicate ? 'duplicate' : ''}><span>{row.question_type || 'single'}</span><b>{row.question}</b><small>{row.subject} · {row.class_level} · {row.topic}</small>{check?.duplicate && <em>Duplicate — skipped</em>}{check && !check.subject_exists && <em>New subject (admin only)</em>}{check?.subject_exists && !check.topic_exists && <em>New topic (admin only)</em>}</div>})}{rows.length > 10 && <small>And {rows.length - 10} more valid rows…</small>}</div>}
      {rows.length > 0 && <button className="btn" disabled={busy || errors.length > 0 || rows.every((_, index) => preflight[index]?.duplicate)} onClick={run}>Import {rows.filter((_, index) => !preflight[index]?.duplicate).length} new questions</button>}
      {out && <p role="status">{out}</p>}
    </div>
  )
}

