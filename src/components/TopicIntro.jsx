import { BookOpen, CheckCircle2, KeyRound, Play } from 'lucide-react'
import { useAuth } from '../auth'
import { getQuizTheme } from '../lib/quizThemes'
import RichText from './RichText'
import SoundToggle from './SoundToggle'
import ThemeMotion from './ThemeMotion'

export default function TopicIntro({ topic, questionCount, onStart }) {
  const { session } = useAuth()
  const theme = getQuizTheme(session?.user?.id)
  const objectives = topic?.learning_objectives || []
  const points = topic?.key_points || []
  const summary = topic?.summary || `This short lesson introduces ${topic?.title || 'the topic'}. Read it carefully, then use the quiz to practise what you have learned.`
  return <div className={`topic-intro theme-${theme.id}`} style={{ '--quest-bg': `url(${theme.image})` }}>
    <ThemeMotion theme={theme.id} />
    <header className="quest-hud topic-intro-hud">
      <div className="quest-logo"><span><BookOpen size={24} /></span><b>Study<span>Quest</span></b></div>
      <SoundToggle theme={theme.id} />
    </header>
    <main className="topic-lesson">
      <div className="topic-lesson-label"><BookOpen size={18} /> Learn before you play</div>
      <small>{topic?.subjects?.name || 'Practice topic'}</small>
      <h1>{topic?.title || 'Topic overview'}</h1>
      <div className="topic-summary"><RichText text={summary} /></div>
      {(objectives.length > 0 || points.length > 0) && <div className="topic-learning-grid">
        {objectives.length > 0 && <section><h2><CheckCircle2 /> What you will learn</h2><ul>{objectives.map((x, i) => <li key={i}><RichText text={x} /></li>)}</ul></section>}
        {points.length > 0 && <section><h2><KeyRound /> Key ideas</h2><ul>{points.map((x, i) => <li key={i}><RichText text={x} /></li>)}</ul></section>}
      </div>}
      <div className="topic-start"><span><b>{questionCount} questions</b><small>Take your time and apply what you just learned.</small></span><button type="button" onClick={onStart}>Start quiz <Play size={19} fill="currentColor" /></button></div>
    </main>
  </div>
}
