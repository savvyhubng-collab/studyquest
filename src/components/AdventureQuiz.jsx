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
  const platforms = [[11, 49], [17, 45], [24, 41], [32, 37.5], [41, 34], [50, 31], [59, 28.5], [67, 26], [73, 23]]
  const routePos = progress * (platforms.length - 1)
  const step = Math.min(Math.floor(routePos), platforms.length - 2)
  const mix = routePos - step
  const left = platforms[step][0] + (platforms[step + 1][0] - platforms[step][0]) * mix
  const top = platforms[step][1] + (platforms[step + 1][1] - platforms[step][1]) * mix
  const travelerStyle = { left: `${left}%`, top: `${top}%`, width: `${112 - progress * 40}px` }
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

      <div className="quest-traveler" style={travelerStyle} aria-hidden="true"><img key={current} className="quest-jumper" src={questStudent} alt="" /></div>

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