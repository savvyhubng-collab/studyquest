import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import RichText from '../components/RichText'
import QImage from '../components/QImage'
import Results from './Results'
import SoundToggle from '../components/SoundToggle'
import { playSound } from '../lib/sound'

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

export default function Mock() {
  const { subject, level } = useParams()
  const { refresh } = useAuth()
  const [exam, setExam] = useState(null)
  const [i, setI] = useState(0)
  const [answers, setAnswers] = useState({})
  const [left, setLeft] = useState(0)
  const [result, setResult] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const endAt = useRef(0)
  const sending = useRef(false)

  async function start() {
    playSound('submit')
    setErr(''); setBusy(true)
    const { data, error } = await supabase.rpc('start_mock', { p_subject: subject, p_level: level, p_count: 20 })
    setBusy(false)
    if (error) return setErr(error.message)
    endAt.current = Date.now() + data.time_limit_sec * 1000
    setLeft(data.time_limit_sec); setExam(data)
  }

  const submit = useCallback(async () => {
    if (sending.current || !exam) return
    playSound('submit')
    sending.current = true; setBusy(true); setErr('')
    const payload = exam.questions.map((q) => ({ question_id: q.id, selected_id: answers[q.id] || null }))
    const { data, error } = await supabase.rpc('submit_mock', { p_attempt: exam.attempt_id, p_answers: payload })
    setBusy(false)
    if (error) { sending.current = false; return setErr(`${error.message}. Check your connection, then press Submit again.`) }
    setResult(data); refresh()
  }, [exam, answers, refresh])

  useEffect(() => {
    if (!exam || result) return
    const t = setInterval(() => {
      const s = Math.max(0, Math.round((endAt.current - Date.now()) / 1000))
      setLeft(s)
      if (s === 0) { clearInterval(t); submit() }
    }, 1000)
    return () => clearInterval(t)
  }, [exam, result, submit])

  if (result) return <Results result={result} questions={exam.questions} />

  if (!exam) {
    return (
      <div className="card">
        <h2 className="text-2xl">Mock exam, {level}</h2>
        <p className="mt-2">Up to 20 mixed questions from this subject. You get 1 minute per question. The timer starts when you press Start and your answers are submitted automatically when time is up. Score 70% or more for a 20 XP bonus.</p>
        {!navigator.onLine && <p className="mt-2" role="alert">Mock exams need an internet connection.</p>}
        {err && <p className="mt-2" role="alert" style={{ color: 'var(--color-margin)' }}>{err}</p>}
        <div className="mt-3 flex gap-2">
          <button className="btn" onClick={start} disabled={busy || !navigator.onLine}>Start exam</button>
          <Link to="/" className="btn btn-ghost no-underline">Back</Link>
        </div>
      </div>
    )
  }

  const qs = exam.questions
  const q = qs[i]
  const answered = Object.keys(answers).length
  function confirmSubmit() {
    const open = qs.length - answered
    if (open === 0 || window.confirm(`${open} question${open > 1 ? 's' : ''} unanswered. Submit anyway?`)) submit()
  }

  return (
    <>
      <div className="sticky-bar">
        <div className="flex items-center justify-between">
          <span>Question {i + 1} of {qs.length}</span>
          <div className="flex items-center gap-2"><SoundToggle /><span role="timer" className={'timer ' + (left <= 60 ? 'low' : '')}>{fmt(left)}</span></div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {qs.map((x, n) => (
            <button key={x.id} className={'pal ' + (answers[x.id] ? 'done ' : '') + (n === i ? 'cur' : '')}
              onClick={() => { playSound('move'); setI(n) }} aria-label={`Go to question ${n + 1}`}>{n + 1}</button>
          ))}
        </div>
      </div>
      <div className="card mt-3">
        <h3 className="text-xl"><RichText text={q.body} /></h3>
        <QImage q={q} />
        {q.options.map((o) => (
          <button key={o.id} className={'opt ' + (answers[q.id] === o.id ? 'sel' : '')}
            onClick={() => { playSound('select'); setAnswers({ ...answers, [q.id]: o.id }) }}><RichText text={o.text} /></button>
        ))}
      </div>
      {err && <p className="mt-3" role="alert" style={{ color: 'var(--color-margin)' }}>{err}</p>}
      <div className="mt-4 flex justify-between gap-2">
        <button className="btn btn-ghost" disabled={i === 0} onClick={() => { playSound('move'); setI(i - 1) }}>Back</button>
        {i < qs.length - 1 && <button className="btn btn-ghost" onClick={() => { playSound('move'); setI(i + 1) }}>Next</button>}
        <button className="btn" disabled={busy} onClick={confirmSubmit}>Submit exam</button>
      </div>
    </>
  )
}
