import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import { cacheGet, cacheSet, isNetworkError, queueAdd } from '../lib/offline'
import { imgSave } from '../lib/imgcache'
import RichText from '../components/RichText'
import QImage from '../components/QImage'
import Results from './Results'
import SoundToggle from '../components/SoundToggle'
import { playSound } from '../lib/sound'

export default function Quiz() {
  const { id } = useParams()
  const { refresh, session } = useAuth()
  const [qs, setQs] = useState(null)
  const [i, setI] = useState(0)
  const [answers, setAnswers] = useState({})
  const [result, setResult] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [queued, setQueued] = useState(false)

  useEffect(() => {
    (async () => {
      let pool = null
      if (navigator.onLine) {
        const { data, error } = await supabase.rpc('get_quiz', { p_topic: id, p_count: 30 })
        if (!error) { pool = data; cacheSet('pool:' + id, data); data.forEach((x) => x.image_url && imgSave(x.image_url)) }
        else if (!isNetworkError(error)) return setErr(error.message)
      }
      pool = pool ?? cacheGet('pool:' + id)
      if (!pool) return setErr('This topic is not saved for offline use. Open it once while online, or use "Save topics for offline" on the home page.')
      setQs([...pool].sort(() => Math.random() - 0.5).slice(0, 10))
    })()
  }, [id])

  async function finish() {
    playSound('submit')
    setBusy(true)
    const payload = qs.map((q) => ({ question_id: q.id, selected_id: answers[q.id] || null }))
    const { data, error } = navigator.onLine
      ? await supabase.rpc('submit_attempt', { p_topic: id, p_answers: payload })
      : { error: { message: 'offline' } }
    if (error && isNetworkError(error)) {
      queueAdd({ user_id: session.user.id, topic_id: id, answers: payload })
      setQueued(true)
    } else if (error) setErr(error.message)
    else { setResult(data); refresh() }
    setBusy(false)
  }

  if (err) return <p role="alert">{err}</p>
  if (!qs) return <p>Loading questionsâ€¦</p>
  if (qs.length === 0) return <p>No published questions in this topic yet. <Link to="/">Back to topics</Link></p>

  if (queued) {
    return (
      <div className="card">
        <h2 className="text-2xl">Saved on your phone</h2>
        <p className="mt-2">You're offline. As soon as you connect, we'll score this quiz and add your XP automatically.</p>
        <Link to="/" className="btn btn-ghost mt-3 inline-block no-underline">Back to topics</Link>
      </div>
    )
  }

  if (result) return <Results result={result} questions={qs} />

  const q = qs[i]
  const last = i === qs.length - 1
  return (
    <>
      <div className="quiz-tools"><SoundToggle /></div>
      <div className="bar" aria-label="Quiz progress"><i style={{ width: `${((i + 1) / qs.length) * 100}%` }} /></div>
      <p className="mt-2">Question {i + 1} of {qs.length}</p>
      <div className="card mt-2">
        <h3 className="text-xl"><RichText text={q.body} /></h3>
        <QImage q={q} />
        {q.options.map((o) => (
          <button key={o.id} className={'opt ' + (answers[q.id] === o.id ? 'sel' : '')}
            onClick={() => { playSound('select'); setAnswers({ ...answers, [q.id]: o.id }) }}>
            <RichText text={o.text} />
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-between">
        <button className="btn btn-ghost" disabled={i === 0} onClick={() => { playSound('move'); setI(i - 1) }}>Back</button>
        {last
          ? <button className="btn" disabled={busy} onClick={finish}>Submit answers</button>
          : <button className="btn" onClick={() => { playSound('move'); setI(i + 1) }}>Next</button>}
      </div>
    </>
  )
}
