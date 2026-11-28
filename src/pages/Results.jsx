import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import RichText from '../components/RichText'
import QImage from '../components/QImage'
import { levelFor, levelStart, titleFor, XP_PER_LEVEL } from '../auth'
import { playSound } from '../lib/sound'

export default function Results({ result, questions }) {
  const [grow, setGrow] = useState(false)
  useEffect(() => {
    requestAnimationFrame(() => setGrow(true))
    playSound(result.total > 0 && result.score / result.total >= .7 ? 'success' : 'finish')
  }, [result.score, result.total])

  const byId = Object.fromEntries(questions.map((q) => [q.id, q]))
  const gained = result.xp + (result.badge_xp || 0)
  const after = result.total_xp
  const before = after - gained
  const l0 = levelFor(before), l1 = levelFor(after)
  const pct = (xp, l) => ((xp - levelStart(l)) / XP_PER_LEVEL) * 100
  const startPct = l1 > l0 ? 0 : pct(before, l0)

  return (
    <>
      {l1 > l0 && (
        <div className="card mb-3" style={{ background: 'var(--color-hi)' }} role="status">
          <h2 className="text-3xl">Level {l1} reached</h2>
          <p className="mt-1">{titleFor(l1)}</p>
        </div>
      )}
      {(result.new_badges || []).map((b) => (
        <div key={b.id} className="card mb-3 flex items-center gap-3" role="status">
          <span style={{ fontSize: '2.2rem' }} aria-hidden="true">{b.icon}</span>
          <div className="grow"><small>New badge unlocked</small><h3 className="text-xl">{b.name}</h3></div>
          <span className="chip">+{b.xp} XP</span>
        </div>
      ))}
      <div className="card">
        <h2 className="text-3xl">{result.score} / {result.total} correct</h2>
        <p className="mt-2"><span className="chip">+{gained} XP</span></p>
        <div className="bar mt-3" aria-label="XP progress"><i style={{ width: `${grow ? pct(after, l1) : startPct}%` }} /></div>
        <p className="mt-1"><small>{levelStart(l1 + 1) - after} XP to Level {l1 + 1}</small></p>
        {result.bonus && <p className="mt-2">Includes a 20 XP bonus for scoring 70% or more.</p>}
        {result.late && <p className="mt-2">Your answers arrived after time was up, so this attempt earned no XP.</p>}
        {result.capped && <p className="mt-2">You hit today's XP limit. Keep practising, and come back tomorrow for more XP.</p>}
      </div>
      {result.review.map((r) => {
        const q = byId[r.question_id]
        return (
          <div key={r.question_id} className="card mt-3">
            <b><RichText text={q.body} /></b>
            <QImage q={q} />
            {q.options.map((o) => (
              <div key={o.id} className={'opt ' + (o.id === r.correct_id ? 'right' : o.id === r.selected_id ? 'wrong' : '')}><RichText text={o.text} /></div>
            ))}
            {r.explanation && <p className="mt-2"><RichText text={r.explanation} /></p>}
          </div>
        )
      })}
      <div className="mt-4 flex gap-2">
        <button className="btn" onClick={() => location.reload()}>Try again</button>
        <Link to="/" className="btn btn-ghost no-underline">Home</Link>
      </div>
    </>
  )
}
