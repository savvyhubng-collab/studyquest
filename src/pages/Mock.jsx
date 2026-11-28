import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import RichText from '../components/RichText'
import QImage from '../components/QImage'
import AdventureQuiz from '../components/AdventureQuiz'
import Results from './Results'
import { playSound } from '../lib/sound'
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

export default function Mock() {
  const { subject, level } = useParams(), { refresh } = useAuth()
  const [exam, setExam] = useState(null), [i, setI] = useState(0), [answers, setAnswers] = useState({}), [left, setLeft] = useState(0)
  const [result, setResult] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const endAt = useRef(0), sending = useRef(false)
  async function start() { playSound('submit'); setErr(''); setBusy(true); const { data, error } = await supabase.rpc('start_mock', { p_subject: subject, p_level: level, p_count: 20 }); setBusy(false); if (error) return setErr(error.message); endAt.current = Date.now() + data.time_limit_sec * 1000; setLeft(data.time_limit_sec); setExam(data) }
  const submit = useCallback(async () => { if (sending.current || !exam) return; playSound('submit'); sending.current = true; setBusy(true); setErr(''); const payload = exam.questions.map((q) => ({ question_id: q.id, selected_id: answers[q.id] || null })); const { data, error } = await supabase.rpc('submit_mock', { p_attempt: exam.attempt_id, p_answers: payload }); setBusy(false); if (error) { sending.current = false; return setErr(`${error.message}. Check your connection, then press Submit again.`) } setResult(data); refresh() }, [exam, answers, refresh])
  useEffect(() => { if (!exam || result) return; const t = setInterval(() => { const s = Math.max(0, Math.round((endAt.current - Date.now()) / 1000)); setLeft(s); if (s === 0) { clearInterval(t); submit() } }, 1000); return () => clearInterval(t) }, [exam, result, submit])
  if (result) return <Results result={result} questions={exam.questions} />
  if (!exam) return <div className="card"><h2 className="text-2xl">Mock exam, {level}</h2><p className="mt-2">Up to 20 mixed questions. You get 1 minute per question, and the exam submits automatically when time runs out. Score 70% or more for a 20 XP bonus.</p>{!navigator.onLine && <p className="mt-2" role="alert">Mock exams need an internet connection.</p>}{err && <p className="mt-2" role="alert">{err}</p>}<div className="mt-3 flex gap-2"><button className="btn" onClick={start} disabled={busy || !navigator.onLine}>Begin adventure</button><Link to="/" className="btn btn-ghost no-underline">Back</Link></div></div>
  const qs = exam.questions, q = qs[i], answered = Object.keys(answers).length
  const progress = Object.fromEntries(qs.map((x, n) => [n, Boolean(answers[x.id])]))
  const move = (n) => { playSound('move'); setI(n) }
  function confirmSubmit() { const open = qs.length - answered; if (open === 0 || window.confirm(`${open} question${open > 1 ? 's' : ''} unanswered. Submit anyway?`)) submit() }
  return <AdventureQuiz current={i} total={qs.length} answered={progress} onStep={move} timer={{ text: fmt(left), low: left <= 60 }} error={err}
    actions={<><button className="quest-back" disabled={i === 0} onClick={() => move(i - 1)}><ChevronLeft /> Back</button>{i < qs.length - 1 && <button className="quest-next" onClick={() => move(i + 1)}>Next <ChevronRight /></button>}<button className="quest-submit" disabled={busy} onClick={confirmSubmit}>{busy ? 'Submitting…' : 'Submit exam'}</button></>}>
    <h1 className="quest-question"><RichText text={q.body} /></h1><QImage q={q} />
    <div className="quest-options">{q.options.map((o) => <button key={o.id} className={'quest-option ' + (answers[q.id] === o.id ? 'selected' : '')} onClick={() => { playSound('select'); setAnswers({ ...answers, [q.id]: o.id }) }}><RichText text={o.text} /></button>)}</div>
  </AdventureQuiz>
}