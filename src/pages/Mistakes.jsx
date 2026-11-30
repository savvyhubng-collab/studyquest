import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import RichText from '../components/RichText'
import QImage from '../components/QImage'

export default function Mistakes() {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.rpc('my_mistake_review', { p_limit: 50 }).then(({ data, error: loadError }) => {
      if (loadError) setError(loadError.message)
      setItems(data || [])
    })
  }, [])

  return <>
    <div className="mistake-title"><div><h1 className="text-3xl">Review my mistakes</h1><p>Revisit questions you missed. A question disappears after you answer it correctly in a later quiz.</p></div><RefreshCw size={30} /></div>
    {error && <div className="card mt-4" role="alert">{error}</div>}
    {items === null && !error && <p className="mt-4">Loading your review…</p>}
    {items?.length === 0 && <div className="card mistake-empty mt-4"><CheckCircle2 size={42} /><h2>Nothing to review</h2><p>Your latest answer to every attempted question is correct.</p><Link className="btn no-underline" to="/practice">Choose a topic</Link></div>}
    <div className="mistake-list mt-4">
      {(items || []).map((item) => <article className="card mistake-card" key={item.question_id}>
        <small>{item.subject_name} · {item.topic_title}</small>
        <h2><RichText text={item.body} /></h2>
        <QImage q={item} />
        {['fill_blank', 'numeric'].includes(item.question_type) ? <div className="typed-review wrong">
          <span>Your answer: {item.selected_id || 'No answer'}</span>
          <b>Correct answer: {item.correct_id}</b>
        </div> : <div className="mistake-options">
          {(item.options || []).map((option) => {
            const correct = (item.correct_id || '').split(',').includes(option.id)
            const chosenWrong = (item.selected_id || '').split(',').includes(option.id) && !correct
            return <div key={option.id} className={correct ? 'right' : chosenWrong ? 'wrong' : ''}>
              {correct ? <CheckCircle2 /> : chosenWrong ? <XCircle /> : <span />}
              <RichText text={option.text} />
            </div>
          })}
        </div>}
        {item.explanation && <div className="mistake-explanation"><b>Why?</b><RichText text={item.explanation} /></div>}
        <Link className="btn btn-ghost no-underline" to={`/quiz/${item.topic_id}`}>Practise this topic <ArrowRight size={17} /></Link>
      </article>)}
    </div>
  </>
}