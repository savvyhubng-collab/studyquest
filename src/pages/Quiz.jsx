import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import { cacheGet, cacheSet, isNetworkError, queueAdd } from '../lib/offline'
import { imgSave } from '../lib/imgcache'
import RichText from '../components/RichText'
import QImage from '../components/QImage'
import AdventureQuiz from '../components/AdventureQuiz'
import TopicIntro from '../components/TopicIntro'
import Results from './Results'
import { playSound } from '../lib/sound'

export default function Quiz() {
  const { id } = useParams()
  const { refresh, session } = useAuth()
  const [qs, setQs] = useState(null), [topic, setTopic] = useState(null), [started, setStarted] = useState(false)
  const [i, setI] = useState(0), [answers, setAnswers] = useState({})
  const [result, setResult] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [queued, setQueued] = useState(false)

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
    if (!pool) return setErr('This topic is not saved for offline use. Open it once while online, or use "Save topics for offline" on the home page.')
    setTopic(topicInfo || { id, title: 'Topic overview' })
    setQs([...pool].sort(() => Math.random() - 0.5).slice(0, 10))
  })() }, [id])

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
  if (!qs) return <p>Loading topic…</p>
  if (qs.length === 0) return <p>No published questions in this topic yet. <Link to="/">Back to topics</Link></p>
  if (queued) return <div className="card"><h2 className="text-2xl">Saved on your phone</h2><p className="mt-2">You're offline. As soon as you connect, we'll score this quiz.</p><Link to="/" className="btn btn-ghost mt-3 inline-block no-underline">Back to topics</Link></div>
  if (result) return <Results result={result} questions={qs} />
  if (!started) return <TopicIntro topic={topic} questionCount={qs.length} onStart={() => { playSound('submit'); setStarted(true) }} />

  const q = qs[i], last = i === qs.length - 1
  const progress = Object.fromEntries(qs.map((x, n) => [n, Boolean(answers[x.id])]))
  const move = (n) => { playSound('move'); setI(n) }
  return <AdventureQuiz current={i} total={qs.length} answered={progress} onStep={move} error={err}
    actions={<><button className="quest-back" disabled={i === 0} onClick={() => move(i - 1)}><ChevronLeft /> Back</button>{last ? <button className="quest-next" disabled={busy} onClick={finish}>{busy ? 'Finishing…' : 'Finish quest'} <ChevronRight /></button> : <button className="quest-next" onClick={() => move(i + 1)}>Next <ChevronRight /></button>}</>}>
    <h1 className="quest-question"><RichText text={q.body} /></h1><QImage q={q} />
    <div className="quest-options">{q.options.map((o) => <button key={o.id} className={'quest-option ' + (answers[q.id] === o.id ? 'selected' : '')} onClick={() => { playSound('select'); setAnswers({ ...answers, [q.id]: o.id }) }}><RichText text={o.text} /></button>)}</div>
  </AdventureQuiz>
}
