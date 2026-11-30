import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import RichText from '../components/RichText'
import QImage from '../components/QImage'
import AdventureQuiz from '../components/AdventureQuiz'
import Results from './Results'
import { playSound } from '../lib/sound'
import { readAloudEnabled } from '../lib/preferences'
import ReadAloudButton from '../components/ReadAloudButton'
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

export default function Mock() {
  const { subject, level } = useParams(), { refresh } = useAuth()
  const navigate = useNavigate()
  const [exam, setExam] = useState(null), [i, setI] = useState(0), [answers, setAnswers] = useState({}), [left, setLeft] = useState(0)
  const [result, setResult] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const endAt = useRef(0), sending = useRef(false)
  async function start() { playSound('submit'); setErr(''); setBusy(true); const { data, error } = await supabase.rpc('start_mock', { p_subject: subject, p_level: level, p_count: 20 }); setBusy(false); if (error) return setErr(error.message); endAt.current = Date.now() + data.time_limit_sec * 1000; setLeft(data.time_limit_sec); setExam({ ...data, questions: data.questions.map((q) => ({ ...q, match_choices: ['matching', 'image_labeling'].includes(q.question_type) ? [...(q.match_choices || [])].sort(() => Math.random() - 0.5) : q.match_choices })) }) }
  const submit = useCallback(async () => { if (sending.current || !exam) return; playSound('submit'); sending.current = true; setBusy(true); setErr(''); const payload = exam.questions.map((q) => ({ question_id: q.id, selected_id: answers[q.id] || null })); const { data, error } = await supabase.rpc('submit_mock', { p_attempt: exam.attempt_id, p_answers: payload }); setBusy(false); if (error) { sending.current = false; return setErr(`${error.message}. Check your connection, then press Submit again.`) } setResult(data); refresh() }, [exam, answers, refresh])
  useEffect(() => { if (!exam || result) return; const t = setInterval(() => { const s = Math.max(0, Math.round((endAt.current - Date.now()) / 1000)); setLeft(s); if (s === 0) { clearInterval(t); submit() } }, 1000); return () => clearInterval(t) }, [exam, result, submit])
  useEffect(() => { if (exam) requestAnimationFrame(() => document.getElementById('current-question')?.focus({ preventScroll: true })) }, [i, exam])
  if (result) return <Results result={result} questions={exam.questions} />
  if (!exam) return <div className="card"><h2 className="text-2xl">Mock exam, {level}</h2><p className="mt-2">Up to 20 mixed questions. You get 1 minute per question, and the exam submits automatically when time runs out. Score 70% or more for a 20 XP bonus.</p>{!navigator.onLine && <p className="mt-2" role="alert">Mock exams need an internet connection.</p>}{err && <p className="mt-2" role="alert">{err}</p>}<div className="mt-3 flex gap-2"><button className="btn" onClick={start} disabled={busy || !navigator.onLine}>Begin adventure</button><Link to="/" className="btn btn-ghost no-underline">Back</Link></div></div>
  const qs = exam.questions, q = qs[i], answered = Object.keys(answers).length
  const move = (n) => { playSound('move'); setI(n) }
  function chooseMatch(question, promptId, choiceId) {
    const pairs = Object.fromEntries((answers[question.id] || '').split(',').filter(Boolean).map((pair) => pair.split('=')))
    if (choiceId) pairs[promptId] = choiceId
    else delete pairs[promptId]
    const value = Object.entries(pairs).sort(([a], [b]) => a.localeCompare(b)).map((pair) => pair.join('=')).join(',')
    setAnswers({ ...answers, [question.id]: value })
  }
  function chooseOrder(question, optionId) {
    const order = (answers[question.id] || '').split(',').filter(Boolean)
    const next = order.includes(optionId) ? order.filter((id) => id !== optionId) : [...order, optionId]
    setAnswers({ ...answers, [question.id]: next.join(',') })
  }
  function confirmSubmit() { const open = qs.length - answered; if (open === 0 || window.confirm(`${open} question${open > 1 ? 's' : ''} unanswered. Submit anyway?`)) submit() }
  return <AdventureQuiz current={i} total={qs.length} onExit={() => navigate(`/practice?s=${subject}`)} timer={{ text: fmt(left), low: left <= 60 }} error={err}
    actions={<>{i < qs.length - 1 && <button className="quest-next" onClick={() => move(i + 1)}>Next <ChevronRight /></button>}<button className="quest-submit" disabled={busy} onClick={confirmSubmit}>{busy ? 'SubmittingÃ¢â‚¬Â¦' : 'Submit exam'}</button></>}>
    {q.passage_text && <section className="quiz-passage"><small>{q.passage_group ? 'Passage · ' + q.passage_group : 'Read the passage'}</small><RichText text={q.passage_text} /></section>}
    <h1 id="current-question" tabIndex="-1" aria-describedby="quiz-progress" className="quest-question"><RichText text={q.body} /></h1><div className="quest-question-tools"><ReadAloudButton question={q} auto={readAloudEnabled()} /></div><QImage q={q} />
    {q.question_type === 'multiple_select' && <p className="multi-instruction">Choose all correct answers.</p>}
    {['matching', 'image_labeling'].includes(q.question_type) ? <div className="matching-question">
      {q.options.map((prompt) => {
        const pairs = Object.fromEntries((answers[q.id] || '').split(',').filter(Boolean).map((pair) => pair.split('=')))
        return <label key={prompt.id}><span><RichText text={prompt.text} /></span><select className="field" value={pairs[prompt.id] || ''} onChange={(e) => chooseMatch(q, prompt.id, e.target.value)}>
          <option value="">Choose a match</option>
          {(q.match_choices || []).map((choice) => <option key={choice.id} value={choice.id}>{choice.text}</option>)}
        </select></label>
      })}
    </div> : q.question_type === 'ordering' ? <div className="ordering-question"><p>Select each step in the correct order.</p>{q.options.map((option) => { const order = (answers[q.id] || '').split(',').filter(Boolean); const position = order.indexOf(option.id); return <button type="button" key={option.id} className={'quest-option' + (position >= 0 ? ' selected' : '')} onClick={() => chooseOrder(q, option.id)}><span className="order-number">{position >= 0 ? position + 1 : '–'}</span><RichText text={option.text} /></button> })}</div> : ['fill_blank', 'numeric'].includes(q.question_type) ? <div className="typed-answer">
      <label htmlFor={'answer-' + q.id}>{q.question_type === 'numeric' ? 'Enter your number' : 'Type your answer'}</label>
      <input id={'answer-' + q.id} type={q.question_type === 'numeric' ? 'number' : 'text'} step="any" inputMode={q.question_type === 'numeric' ? 'decimal' : 'text'}
        value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
    </div> : <div className="quest-options">{q.options.map((o) => {
      const selected = (answers[q.id] || '').split(',').includes(o.id)
      return <button key={o.id} aria-pressed={selected} className={'quest-option ' + (selected ? 'selected' : '')} onClick={() => {
        playSound('select')
        if (q.question_type !== 'multiple_select') return setAnswers({ ...answers, [q.id]: o.id })
        const current = (answers[q.id] || '').split(',').filter(Boolean)
        const next = current.includes(o.id) ? current.filter((id) => id !== o.id) : [...current, o.id]
        setAnswers({ ...answers, [q.id]: next.sort().join(',') })
      }}><RichText text={o.text} /></button>
    })}</div>}
  </AdventureQuiz>
}
