import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CalendarCheck2, CheckCircle2, Clock3, RotateCcw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { dailyQuestionGoal } from '../lib/preferences'
import RichText from '../components/RichText'

const stageText = (item) => !item.last_correct ? 'Retry now' : ['First review', '1-day review', '3-day review', '7-day review', '14-day review'][item.review_stage] || 'Review'

export default function DailyPlan() {
  const [reviews, setReviews] = useState(null)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const goal = dailyQuestionGoal()

  useEffect(() => {
    Promise.all([
      supabase.rpc('my_daily_reviews', { p_limit: 30 }),
      supabase.rpc('my_daily_progress'),
    ]).then(([reviewResult, progressResult]) => {
      const loadError = reviewResult.error || progressResult.error
      if (loadError) setError(loadError.message)
      setReviews(reviewResult.data || [])
      setProgress(progressResult.data || { answered: 0, correct: 0, due: 0 })
    })
  }, [])

  const grouped = useMemo(() => Object.values((reviews || []).reduce((groups, item) => {
    groups[item.topic_id] ||= { id: item.topic_id, title: item.topic_title, subject: item.subject_name, items: [] }
    groups[item.topic_id].items.push(item)
    return groups
  }, {})), [reviews])
  const answered = progress?.answered || 0
  const percent = Math.min(100, Math.round(answered / goal * 100))

  return <>
    <header className="daily-head"><div><small>Today's learning</small><h1 className="text-3xl">Daily Plan</h1><p>Short, well-timed reviews help knowledge stay with you.</p></div><CalendarCheck2 size={42} /></header>
    {error && <div className="card mt-4" role="alert">{error}</div>}
    <section className="card daily-goal mt-4">
      <div className="daily-goal-top"><span><b>{answered} / {goal}</b><small>questions completed today</small></span><strong>{percent}%</strong></div>
      <div className="daily-goal-track"><i style={{ width: `${percent}%` }} /></div>
      {answered >= goal ? <p><CheckCircle2 /> Daily goal complete—excellent work!</p> : <p><Clock3 /> {goal - answered} more question{goal - answered === 1 ? '' : 's'} to reach your goal.</p>}
    </section>

    {reviews === null && !error && <p className="mt-4">Preparing today's reviews…</p>}
    {reviews?.length === 0 && <div className="card daily-clear mt-4"><CheckCircle2 size={42} /><h2>You're caught up</h2><p>No spaced reviews are due. You can continue with a new topic.</p><Link className="btn no-underline" to="/learning-path">Open Learning Path</Link></div>}

    {grouped.length > 0 && <div className="daily-review-list mt-4">
      <div className="daily-review-heading"><div><RotateCcw /><h2>Due for review</h2></div><span>{reviews.length} question{reviews.length === 1 ? '' : 's'}</span></div>
      {grouped.map((group) => <section className="card daily-topic" key={group.id}>
        <div><small>{group.subject}</small><h2>{group.title}</h2></div>
        <div className="daily-question-list">{group.items.slice(0, 3).map((item) => <div key={item.question_id}><span>{stageText(item)}</span><RichText text={item.body} /></div>)}</div>
        {group.items.length > 3 && <small>+{group.items.length - 3} more due in this topic</small>}
        <Link className="btn no-underline" to={`/quiz/${group.id}`}>Review this topic <ArrowRight size={18} /></Link>
      </section>)}
    </div>}
  </>
}