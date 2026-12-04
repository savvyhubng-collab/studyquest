import { useState } from 'react'
import { Flag } from 'lucide-react'
import { supabase } from '../lib/supabase'

export default function ReportQuestion({ questionId }) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState('incorrect_answer')
  const [details, setDetails] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault(); setBusy(true); setMessage('')
    const { error } = await supabase.rpc('report_question', { p_question: questionId, p_reason: reason, p_details: details || null })
    setBusy(false)
    if (error) setMessage(error.message)
    else { setMessage('Thanks. The content team will review this question.'); setDetails(''); setOpen(false) }
  }
  return <div className="report-question">
    <button type="button" className="quiz-tool-button" onClick={() => setOpen(!open)} aria-expanded={open}><Flag size={17} /> Report</button>
    {open && <form className="report-popover" onSubmit={submit}><b>What is wrong?</b>
      <select className="field" value={reason} onChange={(e) => setReason(e.target.value)}><option value="incorrect_answer">Incorrect answer</option><option value="unclear">Unclear wording</option><option value="typo">Typo or formatting</option><option value="broken_image">Broken image</option><option value="other">Other</option></select>
      <textarea className="field" rows="2" maxLength="500" placeholder="Optional details" value={details} onChange={(e) => setDetails(e.target.value)} />
      <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send report'}</button>
    </form>}
    {message && <small role="status">{message}</small>}
  </div>
}
