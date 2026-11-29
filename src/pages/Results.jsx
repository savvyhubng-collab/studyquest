import { useEffect, useState } from 'react'
import { ArrowRight, Check, ChevronDown, ChevronUp, GraduationCap, RotateCcw, Star, Trophy, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import RichText from '../components/RichText'
import QImage from '../components/QImage'
import { levelFor, levelStart, titleFor, useAuth, XP_PER_LEVEL } from '../auth'
import { playSound } from '../lib/sound'
import { getQuizTheme } from '../lib/quizThemes'
import CountUp from '../components/CountUp'

export default function Results({ result, questions }) {
  const { session } = useAuth()
  const theme = getQuizTheme(session?.user?.id)
  const [grow, setGrow] = useState(false)
  const [showReview, setShowReview] = useState(false)
  useEffect(() => { requestAnimationFrame(() => setGrow(true)); playSound(result.total > 0 && result.score / result.total >= .7 ? 'success' : 'finish') }, [result.score, result.total])
  const byId = Object.fromEntries(questions.map((q) => [q.id, q]))
  const gained = result.xp + (result.badge_xp || 0), after = result.total_xp, before = after - gained
  const l0 = levelFor(before), l1 = levelFor(after), scorePct = result.total ? Math.round(result.score / result.total * 100) : 0
  const pct = (xp, l) => ((xp - levelStart(l)) / XP_PER_LEVEL) * 100
  const startPct = l1 > l0 ? 0 : pct(before, l0)
  const wrong = result.total - result.score

  return <div className={`results-adventure theme-${theme.id}`} style={{ '--results-bg': `url(${theme.image})` }}>
    <header className="results-brand"><span><GraduationCap size={24} /></span><b>Study<span>Quest</span></b><Link to="/" aria-label="Home">Ã¢Å’â€š</Link></header>
    <section className="results-hero">
      <div className="results-complete"><Trophy size={30} /><small>Adventure complete</small><h1>Quiz Complete!</h1></div>
      <div className="results-score"><Star fill="currentColor" /><span><small>Score</small><b>{scorePct}%</b><em>{result.score} / {result.total} correct</em></span></div>
    </section>

    <main className="results-content">
      {l1 > l0 && <div className="result-unlock" role="status"><Trophy /><span><b>Level {l1} reached</b><small>{titleFor(l1)}</small></span></div>}
      {(result.new_badges || []).map((b) => <div key={b.id} className="result-unlock" role="status"><span className="result-badge-icon">{b.icon}</span><span><small>New badge unlocked</small><b>{b.name}</b></span><strong><CountUp value={b.xp} prefix="+" suffix=" XP" /></strong></div>)}
      <section className="results-summary">
        <div className="result-counts"><div><i className="correct"><Check /></i><span>Correct answers</span><b>{result.score}</b></div><div><i className="wrong"><X /></i><span>Wrong answers</span><b>{wrong}</b></div></div>
        <div className="result-xp"><span>XP</span><small>XP earned</small><b><CountUp value={gained} prefix="+" suffix=" XP" /></b></div>
        <div className="result-level"><span>Level {l1}</span><div className="bar"><i style={{ width: `${grow ? pct(after, l1) : startPct}%` }} /></div><small><CountUp value={levelStart(l1 + 1) - after} suffix={` XP to Level ${l1 + 1}`} /></small></div>
      </section>
      <div className="result-message"><Trophy size={22} />{scorePct >= 70 ? 'Great job! The next adventure is waiting.' : 'Keep goingÃ¢â‚¬â€every attempt takes you closer to the castle.'}</div>
      {result.bonus && <p className="result-note">Includes a 20 XP bonus for scoring 70% or more.</p>}
      {result.late && <p className="result-note">Your answers arrived after time was up, so this attempt earned no XP.</p>}
      {result.capped && <p className="result-note">You reached today's XP limit. Come back tomorrow for more XP.</p>}

      <button className="results-view-more" type="button" onClick={() => setShowReview(!showReview)} aria-expanded={showReview}>
        <span>{showReview ? 'Hide answer review' : 'View more: correct & wrong answers'}</span>{showReview ? <ChevronUp /> : <ChevronDown />}
      </button>
      {showReview && <section className="results-review"><div className="results-review-head"><h2>Answer review</h2><p>Green shows the correct option. Red shows the option you selected incorrectly.</p></div>
        {result.review.map((r, n) => { const q = byId[r.question_id]; return <article key={r.question_id} className="result-question"><span className="result-number">{n + 1}</span><b><RichText text={q.body} /></b><QImage q={q} />{q.options.map((o) => <div key={o.id} className={'opt ' + (o.id === r.correct_id ? 'right' : o.id === r.selected_id ? 'wrong' : '')}><RichText text={o.text} /></div>)}{r.explanation && <p className="result-explanation"><RichText text={r.explanation} /></p>}</article> })}
      </section>}
      <div className="results-actions"><button onClick={() => location.reload()}><RotateCcw />Try again</button><Link to="/">Continue<ArrowRight /></Link></div>
    </main>
  </div>
}

