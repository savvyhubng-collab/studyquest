import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'

const LABELS = { incorrect_answer: 'Incorrect answer', unclear: 'Unclear', typo: 'Typo / formatting', broken_image: 'Broken image', other: 'Other' }
export default function Reports() {
  const [rows, setRows] = useState(null), [error, setError] = useState('')
  async function load() { const { data, error } = await supabase.rpc('admin_question_reports');setError(error?.message || '');setRows(data || []) }
  useEffect(() => { load() }, [])
  async function resolve(id, status) { const { error } = await supabase.rpc('resolve_question_report', { p_id: id, p_status: status });if(error)setError(error.message);else load() }
  if (!rows) return <p>Loading reports…</p>
  return <section className="admin-panel"><div className="admin-panel-title"><div><h2>Question reports</h2><p>Review issues raised by learners.</p></div></div>
    {error && <p role="alert">{error}</p>}
    <div className="quality-report-list">{rows.map((r) => <article key={r.id} className={r.status !== 'open' ? 'closed' : ''}>
      <span><b>{LABELS[r.reason] || r.reason}</b><small>{r.reporter} · {new Date(r.created_at).toLocaleDateString()}</small></span>
      <p>{r.body}</p>{r.details && <blockquote>{r.details}</blockquote>}<em>{r.status}</em>
      {r.status === 'open' && <div><button className="tab" onClick={() => resolve(r.id, 'resolved')}><Check size={15}/> Resolved</button><button className="tab" onClick={() => resolve(r.id, 'dismissed')}><X size={15}/> Dismiss</button></div>}
    </article>)}{!rows.length && <p>No learner reports yet.</p>}</div>
  </section>
}
