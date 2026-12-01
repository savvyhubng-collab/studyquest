import { useEffect, useState } from 'react'
import { ArrowRight, Check, ChevronDown, ChevronUp, GraduationCap, RotateCcw, Star, Trophy, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import RichText from '../components/RichText'
import QImage from '../components/QImage'
import { levelFor, levelStart, titleFor, useAuth, XP_PER_LEVEL } from '../auth'
import { playSound } from '../lib/sound'
import { getQuizTheme } from '../lib/quizThemes'
import CountUp from '../components/CountUp'
import { supabase } from '../lib/supabase'

function matchingRows(question, value) {
  const pairs = Object.fromEntries((value || '').split(',').filter(Boolean).map((pair) => pair.split('=')))
  return (question.options || []).map((prompt) => ({
    prompt: prompt.text,
    answer: (question.match_choices || []).find((choice) => choice.id === pairs[prompt.id])?.text || 'No match',
  }))
}

function orderedText(question, value) {
  const byId = Object.fromEntries((question.options || []).map((option) => [option.id, option.text]))
  return (value || '').split(',').filter(Boolean).map((id) => byId[id] || id).join(' → ') || 'No answer'
}

export default function Results({ result, questions }) {
  const { session } = useAuth()
  const theme = getQuizTheme(session?.user?.id)
  const [grow, setGrow] = useState(false)
  const [showReview, setShowReview] = useState(false)
  const [masteryUnlocks,setMasteryUnlocks]=useState([])
  useEffect(() => { requestAnimationFrame(() => setGrow(true)); playSound(result.total > 0 && result.score / result.total >= .7 ? 'success' : 'finish') }, [result.score, result.total])
  useEffect(()=>{supabase.rpc('my_gamification').then(({data})=>setMasteryUnlocks(data?.new_unlocks||[]))},[result.total_xp])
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
      {masteryUnlocks.map((unlock)=><div key={unlock.item_id} className="result-unlock mastery-celebration" role="status"><Trophy/><span><small>Subject achievement unlocked</small><b>{unlock.name}</b></span></div>)}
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
        {result.review.map((r, n) => { const q = byId[r.question_id]; return <article key={r.question_id} className="result-question"><span className="result-number">{n + 1}</span><b><RichText text={q.body} /></b><QImage q={q} />{['matching', 'image_labeling'].includes(q.question_type) ? <div className={'matching-review ' + (r.is_correct ? 'right' : 'wrong')}>{matchingRows(q, r.selected_id).map((row, i) => <div key={i}><span>{row.prompt}</span><b>{row.answer}</b></div>)}</div> : q.question_type === 'ordering' ? <div className={'typed-review ' + (r.is_correct ? 'right' : 'wrong')}><span>Your order: {orderedText(q, r.selected_id)}</span><b>Correct order: {orderedText(q, r.correct_id)}</b></div> : ['fill_blank', 'numeric'].includes(q.question_type) ? <div className={'typed-review ' + (r.is_correct ? 'right' : 'wrong')}><span>Your answer: {r.selected_id || 'No answer'}</span><b>Correct answer: {r.correct_id}</b></div> : q.options.map((o) => <div key={o.id} className={'opt ' + ((r.correct_id || '').split(',').includes(o.id) ? 'right' : (r.selected_id || '').split(',').includes(o.id) ? 'wrong' : '')}><RichText text={o.text} /></div>)}{r.explanation && <p className="result-explanation"><RichText text={r.explanation} /></p>}</article> })}
      </section>}
      <div className="results-actions"><button onClick={() => location.reload()}><RotateCcw />Try again</button><Link to="/">Continue<ArrowRight /></Link></div>
    </main>
  </div>
}

