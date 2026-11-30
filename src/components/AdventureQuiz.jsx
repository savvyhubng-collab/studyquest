import { ArrowLeft, Clock3, GraduationCap, Sparkles, Star } from 'lucide-react'
import { levelFor, useAuth } from '../auth'
import SoundToggle from './SoundToggle'
import CountUp from './CountUp'
import { getQuizTheme } from '../lib/quizThemes'
import ThemeMotion from './ThemeMotion'

export default function AdventureQuiz({ current, total, timer, onExit, children, actions, error }) {
  const { stats, session } = useAuth()
  const theme = getQuizTheme(session?.user?.id)
  const xp = stats?.total_xp || 0
  const level = levelFor(xp)
  return <div className={`adventure-quiz theme-${theme.id}`} style={{ '--quest-bg': `url(${theme.image})` }}>
    <ThemeMotion theme={theme.id} />
    <header className="quest-hud">
      <div className="quest-brand-row">
        {onExit && <button type="button" className="quest-exit" onClick={onExit} aria-label="Back to topics"><ArrowLeft size={21} /><span>Back</span></button>}
        <div className="quest-logo"><span><GraduationCap size={24} /></span><b>Study<span>Quest</span></b></div>
      </div>
      <div className="quest-hud-stats">
        <div className="quest-stat"><Star size={21} fill="currentColor" /><b><CountUp value={xp} /></b><small>XP</small></div>
        <div className="quest-stat level"><Sparkles size={20} /><b>Level {level}</b></div>
        {timer != null && <div role="timer" className={'quest-stat quest-timer ' + (timer.low ? 'low' : '')}><Clock3 size={21} /><b>{timer.text}</b></div>}
        <SoundToggle theme={theme.id} />
      </div>
    </header>
    <main className="quest-panel" aria-labelledby="quiz-progress">
      <div id="quiz-progress" className="quest-counter" aria-live="polite">Question {current + 1} of {total}</div>
      {children}
      {error && <p className="quest-error" role="alert">{error}</p>}
      <div className="quest-actions">{actions}</div>
    </main>
  </div>
}
