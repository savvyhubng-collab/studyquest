import { Clock3, GraduationCap, Sparkles, Star } from 'lucide-react'
import { levelFor, useAuth } from '../auth'
import SoundToggle from './SoundToggle'
import questBg from '../assets/quiz-adventure-v2.webp'
import questStudent from '../assets/quest-student.webp'

export default function AdventureQuiz({ current, total, timer, answered = {}, onStep, children, actions, error }) {
  const { stats } = useAuth()
  const xp = stats?.total_xp || 0
  const level = levelFor(xp)
  const progress = total > 1 ? current / (total - 1) : 0
  const travelerStyle = { left: `${6 + progress * 64}%`, top: `${39 - progress * 23}%`, width: `${108 - progress * 34}px` }
  return (
    <div className="adventure-quiz" style={{ '--quest-bg': `url(${questBg})` }}>
      <header className="quest-hud">
        <div className="quest-logo"><span><GraduationCap size={24} /></span><b>Study<span>Quest</span></b></div>
        <div className="quest-hud-stats">
          <div className="quest-stat"><Star size={21} fill="currentColor" /><b>{xp.toLocaleString()}</b><small>XP</small></div>
          <div className="quest-stat level"><Sparkles size={20} /><b>Level {level}</b></div>
          {timer != null && <div role="timer" className={'quest-stat quest-timer ' + (timer.low ? 'low' : '')}><Clock3 size={21} /><b>{timer.text}</b></div>}
          <SoundToggle />
        </div>
      </header>

      <div className="quest-traveler" style={travelerStyle} aria-hidden="true"><img src={questStudent} alt="" /></div>

      <div className="quest-journey" aria-label={`Question ${current + 1} of ${total}`}>
        <div className="quest-route">
          {Array.from({ length: total }, (_, n) => (
            <button type="button" key={n} className={(n < current ? 'passed ' : '') + (n === current ? 'current ' : '') + (answered[n] ? 'answered' : '')}
              onClick={() => onStep?.(n)} disabled={!onStep} aria-label={`Go to question ${n + 1}`} aria-current={n === current ? 'step' : undefined}>
              {n < current || answered[n] ? '★' : n + 1}
            </button>
          ))}
        </div>
      </div>

      <main className="quest-panel">
        <div className="quest-counter">Question {current + 1} of {total}</div>
        {children}
        {error && <p className="quest-error" role="alert">{error}</p>}
        <div className="quest-actions">{actions}</div>
      </main>
    </div>
  )
}