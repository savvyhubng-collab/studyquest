import { useEffect, useState } from 'react'
import { CheckCircle2, ChevronRight, XCircle } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import { cacheGet, cacheSet, isNetworkError, queueAdd } from '../lib/offline'
import { imgSave } from '../lib/imgcache'
import { practiceFeedbackEnabled, readAloudEnabled } from '../lib/preferences'
import RichText from '../components/RichText'
import QImage from '../components/QImage'
import AdventureQuiz from '../components/AdventureQuiz'
import TopicIntro from '../components/TopicIntro'
import BookmarkButton from '../components/BookmarkButton'
import ReadAloudButton from '../components/ReadAloudButton'
import ReportQuestion from '../components/ReportQuestion'
import Results from './Results'
import { playSound } from '../lib/sound'

export default function Quiz() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { refresh, session } = useAuth()
  const [qs, setQs] = useState(null), [topic, setTopic] = useState(null), [started, setStarted] = useState(false)
  const [i, setI] = useState(0), [answers, setAnswers] = useState({}), [feedback, setFeedback] = useState({})
  const [result, setResult] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [queued, setQueued] = useState(false)
  const [checking, setChecking] = useState(false)
  const learningMode = practiceFeedbackEnabled()

  useEffect(() => { (async () => {
    let pool = null, topicInfo = null
    if (navigator.onLine) {
      const [quizResult, topicResult] = await Promise.all([
        supabase.rpc('get_quiz', { p_topic: id, p_count: 30 }),
        supabase.from('topics').select('*, subjects(name)').eq('id', id).maybeSingle(),
      ])
      if (!quizResult.error) { pool = quizResult.data; cacheSet('pool:' + id, pool); pool.forEach((x) => x.image_url && imgSave(x.image_url)) }
      else if (!isNetworkError(quizResult.error)) return setErr(quizResult.error.message)
      if (topicResult.data) { topicInfo = topicResult.data; cacheSet('topic:' + id, topicInfo) }
    }
    pool = pool ?? cacheGet('pool:' + id)
    topicInfo = topicInfo ?? cacheGet('topic:' + id)
    if (!pool) return setErr('This topic is not saved for offline use. Open it once while online, or save it for offline use on the Practice page.')
    setTopic(topicInfo || { id, title: 'Topic overview' })
    setQs([...pool].sort(() => Math.random() - 0.5).slice(0, 10).map((q) => ({ ...q, match_choices: ['matching', 'image_labeling'].includes(q.question_type) ? [...(q.match_choices || [])].sort(() => Math.random() - 0.5) : q.match_choices })))
  })() }, [id])
  useEffect(() => {
    if (started) requestAnimationFrame(() => document.getElementById('current-question')?.focus({ preventScroll: true }))
  }, [i, started])

  async function checkAnswer(question, selectedId) {
    if (!learningMode || !navigator.onLine) return
    setChecking(true); setErr('')
    const { data, error } = await supabase.rpc('check_practice_answer', { p_question: question.id, p_selected: selectedId })
    setChecking(false)
    if (error) return setErr(error.message)
    setFeedback((current) => ({ ...current, [question.id]: data }))
    playSound(data.is_correct ? 'success' : 'finish')
  }

  function choose(question, optionId) {
    if (feedback[question.id] || checking) return
    playSound('select')
    if (question.question_type === 'multiple_select') {
      const selected = (answers[question.id] || '').split(',').filter(Boolean)
      const next = selected.includes(optionId) ? selected.filter((id) => id !== optionId) : [...selected, optionId]
      setAnswers((current) => ({ ...current, [question.id]: next.sort().join(',') }))
      return
    }
    setAnswers((current) => ({ ...current, [question.id]: optionId }))
    checkAnswer(question, optionId)
  }

  function chooseMatch(question, promptId, choiceId) {
    const pairs = Object.fromEntries((answers[question.id] || '').split(',').filter(Boolean).map((pair) => pair.split('=')))
    if (choiceId) pairs[promptId] = choiceId
    else delete pairs[promptId]
    const value = Object.entries(pairs).sort(([a], [b]) => a.localeCompare(b)).map((pair) => pair.join('=')).join(',')
    setAnswers((current) => ({ ...current, [question.id]: value }))
  }

  function chooseOrder(question, optionId) {
    const order = (answers[question.id] || '').split(',').filter(Boolean)
    const next = order.includes(optionId) ? order.filter((id) => id !== optionId) : [...order, optionId]
    setAnswers((current) => ({ ...current, [question.id]: next.join(',') }))
  }

  async function finish() {
    playSound('submit'); setBusy(true)
    const payload = qs.map((q) => ({ question_id: q.id, selected_id: answers[q.id] || null }))
    const { data, error } = navigator.onLine ? await supabase.rpc('submit_attempt', { p_topic: id, p_answers: payload }) : { error: { message: 'offline' } }
    if (error && isNetworkError(error)) { queueAdd({ user_id: session.user.id, topic_id: id, answers: payload }); setQueued(true) }
    else if (error) setErr(error.message)
    else { setResult(data); refresh() }
    setBusy(false)
  }

  if (err && !qs) return <p role="alert">{err}</p>
  if (!qs) return <p>Loading topicâ€¦</p>
  if (qs.length === 0) return <p>No published questions in this topic yet. <Link to="/practice">Back to topics</Link></p>
  if (queued) return <div className="card"><h2 className="text-2xl">Saved on your phone</h2><p className="mt-2">You're offline. As soon as you connect, we'll score this quiz.</p><Link to="/practice" className="btn btn-ghost mt-3 inline-block no-underline">Back to topics</Link></div>
  if (result) return <Results result={result} questions={qs} />
  if (!started) return <TopicIntro topic={topic} questionCount={qs.length} onStart={() => { playSound('submit'); setStarted(true) }} />

  const q = qs[i], last = i === qs.length - 1, currentFeedback = feedback[q.id]
  const move = (next) => { playSound('move'); setErr(''); setI(next) }
  const structured = ['matching', 'image_labeling', 'ordering'].includes(q.question_type)
  const answerComplete = !structured || (answers[q.id] || '').split(',').filter(Boolean).length === q.options.length
  const canContinue = Boolean(answers[q.id]) && answerComplete && !checking && (!learningMode || !navigator.onLine || Boolean(currentFeedback))
  return <AdventureQuiz current={i} total={qs.length} onExit={() => navigate(topic?.subject_id ? `/practice?s=${topic.subject_id}` : '/practice')} error={err}
    actions={<>{last
      ? <button className="quest-next" disabled={busy || !canContinue} onClick={finish}>{busy ? 'Finishingâ€¦' : 'Finish quest'} <ChevronRight /></button>
      : <button className="quest-next" disabled={!canContinue} onClick={() => move(i + 1)}>Next <ChevronRight /></button>}</>}>
    {q.passage_text && <section className="quiz-passage"><small>{q.passage_group ? 'Passage · ' + q.passage_group : 'Read the passage'}</small><RichText text={q.passage_text} /></section>}
    <h1 id="current-question" tabIndex="-1" aria-describedby="quiz-progress" className="quest-question"><RichText text={q.body} /></h1><div className="quest-question-tools"><ReadAloudButton question={q} auto={readAloudEnabled()} /><BookmarkButton questionId={q.id} compact /><ReportQuestion questionId={q.id} /></div><QImage q={q} />
    {q.question_type === 'multiple_select' && <p className="multi-instruction">Choose all correct answers, then check your answer.</p>}
    {['matching', 'image_labeling'].includes(q.question_type) ? <div className="matching-question">
      {q.options.map((prompt) => {
        const pairs = Object.fromEntries((answers[q.id] || '').split(',').filter(Boolean).map((pair) => pair.split('=')))
        return <label key={prompt.id}><span><RichText text={prompt.text} /></span><select className="field" value={pairs[prompt.id] || ''} disabled={Boolean(currentFeedback) || checking} onChange={(e) => chooseMatch(q, prompt.id, e.target.value)}>
          <option value="">Choose a match</option>
          {(q.match_choices || []).map((choice) => <option key={choice.id} value={choice.id}>{choice.text}</option>)}
        </select></label>
      })}
    </div> : q.question_type === 'ordering' ? <div className="ordering-question"><p>Select each step in the correct order.</p>{q.options.map((option) => { const order = (answers[q.id] || '').split(',').filter(Boolean); const position = order.indexOf(option.id); return <button type="button" key={option.id} disabled={Boolean(currentFeedback) || checking} className={'quest-option' + (position >= 0 ? ' selected' : '')} onClick={() => chooseOrder(q, option.id)}><span className="order-number">{position >= 0 ? position + 1 : '–'}</span><RichText text={option.text} /></button> })}</div> : ['fill_blank', 'numeric'].includes(q.question_type) ? <div className="typed-answer">
      <label htmlFor={'answer-' + q.id}>{q.question_type === 'numeric' ? 'Enter your number' : 'Type your answer'}</label>
      <input id={'answer-' + q.id} type={q.question_type === 'numeric' ? 'number' : 'text'} step="any" inputMode={q.question_type === 'numeric' ? 'decimal' : 'text'}
        value={answers[q.id] || ''} disabled={Boolean(currentFeedback) || checking}
        onChange={(e) => setAnswers((current) => ({ ...current, [q.id]: e.target.value }))} />
    </div> : <div className="quest-options">{q.options.map((option) => {
      const selectedIds = (answers[q.id] || '').split(',').filter(Boolean)
      const correctIds = (currentFeedback?.correct_id || '').split(',').filter(Boolean)
      const selected = selectedIds.includes(option.id)
      const correct = correctIds.includes(option.id)
      const wrong = selected && currentFeedback && !correct
      return <button key={option.id} aria-pressed={selected} disabled={Boolean(currentFeedback) || checking} className={`quest-option${selected ? ' selected' : ''}${correct ? ' answer-correct' : ''}${wrong ? ' answer-wrong' : ''}`} onClick={() => choose(q, option.id)}>
        {correct && <CheckCircle2 size={21} />}{wrong && <XCircle size={21} />}<RichText text={option.text} />
      </button>
    })}</div>}
    {['multiple_select', 'fill_blank', 'numeric', 'matching', 'ordering', 'image_labeling'].includes(q.question_type) && learningMode && navigator.onLine && !currentFeedback &&
      <button type="button" className="btn check-multiple" disabled={!answers[q.id] || !answerComplete || checking} onClick={() => checkAnswer(q, answers[q.id])}>{checking ? 'Checking…' : 'Check answer'}</button>}
    {currentFeedback && <div className={`answer-feedback ${currentFeedback.is_correct ? 'correct' : 'wrong'}`} role="status">
      <b>{currentFeedback.is_correct ? 'Correct!' : 'Not quite.'}</b>
      {currentFeedback.explanation && <RichText text={currentFeedback.explanation} />}
    </div>}
    {learningMode && !navigator.onLine && <p className="offline-feedback-note">Immediate feedback is unavailable offline. Your quiz will still be scored when you reconnect.</p>}
  </AdventureQuiz>
}
