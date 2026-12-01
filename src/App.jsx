import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Gamepad2, Home, Medal, Play, Settings as Cog } from 'lucide-react'
import { useAuth } from './auth'
import Auth from './pages/Auth'
import Dashboard from './pages/Dashboard'
import Practice from './pages/Practice'
import Quiz from './pages/Quiz'
import Mock from './pages/Mock'
import Leaderboard from './pages/Leaderboard'
import Badges from './pages/Badges'
import Settings from './pages/Settings'
import Activity from './pages/Activity'
import Mistakes from './pages/Mistakes'
import LearningPath from './pages/LearningPath'
import DailyPlan from './pages/DailyPlan'
import StudyTools from './pages/StudyTools'
import Readiness from './pages/Readiness'
import Diagnostic from './pages/Diagnostic'
import Quests from './pages/Quests'
import PlayNow from './pages/PlayNow'
import Admin from './pages/Admin'
import ThemeMotion from './components/ThemeMotion'
import { getQuizTheme } from './lib/quizThemes'
import CountUp from './components/CountUp'
import { animationsEnabled, highContrastEnabled, textSize } from './lib/preferences'

function useOnline() {
  const [on, setOn] = useState(navigator.onLine)
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false)
    window.addEventListener('online', a); window.addEventListener('offline', b)
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) }
  }, [])
  return on
}

const item = ({ isActive }) => 'nav-item ' + (isActive ? 'on' : '')

function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="Main">
      <NavLink to="/" end className={item}><Home size={22} />Home</NavLink>
      <NavLink to="/practice" className={item}><Gamepad2 size={22} />Practice</NavLink>
      <Link to="/play" className="play-btn" aria-label="Continue your quest"><Play size={28} fill="#fff" /></Link>
      <NavLink to="/badges" className={item}><Medal size={22} />Badges</NavLink>
      <NavLink to="/settings" className={item}><Cog size={22} />Settings</NavLink>
    </nav>
  )
}

export default function App() {
  const { session, profile, synced, dismissSynced } = useAuth()
  const online = useOnline()
  const { pathname } = useLocation()
  const [quizTheme, setQuizTheme] = useState(() => getQuizTheme(session?.user?.id))
  const accessibilityClasses = () => `text-${textSize()}${highContrastEnabled() ? ' high-contrast' : ''}${animationsEnabled() ? '' : ' animations-off'}`
  const [accessibilityClass, setAccessibilityClass] = useState(accessibilityClasses)
  useEffect(() => {
    const syncTheme = () => setQuizTheme(getQuizTheme(session?.user?.id))
    syncTheme()
    window.addEventListener('quiz-theme-change', syncTheme)
    return () => window.removeEventListener('quiz-theme-change', syncTheme)
  }, [session?.user?.id])
  useEffect(() => {
    const syncAccessibility = () => setAccessibilityClass(accessibilityClasses())
    window.addEventListener('sq:accessibility-change', syncAccessibility)
    window.addEventListener('sq:animation-change', syncAccessibility)
    return () => { window.removeEventListener('sq:accessibility-change', syncAccessibility); window.removeEventListener('sq:animation-change', syncAccessibility) }
  }, [])
  useEffect(() => {
    requestAnimationFrame(() => document.getElementById('main-content')?.focus({ preventScroll: true }))
  }, [pathname])
  if (session === undefined) return <div className="page">LoadingÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦</div>
  if (!session) return <div className="page"><Auth /></div>

  const staff = profile && profile.role !== 'student'
  if (staff && !pathname.startsWith('/admin')) return <Navigate to="/admin" replace />

  const focus = /^\/(quiz|mock)\//.test(pathname)
  const wide = pathname.startsWith('/admin')
  return (
    <div className={'shell ' + accessibilityClass + ' ' + (wide ? 'wide ' : '') + (focus ? 'focus ' : '') + (!staff ? `app-world world-${quizTheme.id}` : '')} style={!staff ? { '--app-world-bg': `url(${quizTheme.image})` } : undefined}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      {!online && (
        <div className="card mb-3" role="status" style={{ background: 'var(--color-hi)' }}>
          You're offline. Saved topics still work, and quizzes are scored when you reconnect.
        </div>
      )}
      {synced.length > 0 && (
        <div className="card mb-3 flex items-center justify-between gap-2" role="status">
          <span>Offline quizzes scored: {synced.reduce((n, r) => n + r.score, 0)} correct, <CountUp value={synced.reduce((n, r) => n + r.xp + (r.badge_xp || 0), 0)} prefix="+" suffix=" XP." /></span>
          <button className="tab" onClick={dismissSynced}>OK</button>
        </div>
      )}
      {!focus && !staff && <ThemeMotion theme={quizTheme.id} />}
      <main id="main-content" tabIndex="-1" className={!wide && !focus ? 'student-world-content' : undefined}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/practice" element={<Practice />} />
        <Route path="/quiz/:id" element={<Quiz />} />
        <Route path="/mock/:subject/:level" element={<Mock />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/badges" element={<Badges />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/activity" element={<Activity />} />
        <Route path="/mistakes" element={<Mistakes />} />
        <Route path="/learning-path" element={<LearningPath />} />
        <Route path="/daily-plan" element={<DailyPlan />} />
        <Route path="/study-tools" element={<StudyTools />} />
        <Route path="/readiness" element={<Readiness />} />
        <Route path="/diagnostic" element={<Diagnostic />} />
        <Route path="/quests" element={<Quests />} />
        <Route path="/play" element={<PlayNow />} />
        <Route path="/admin/*" element={<Admin />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
            </main>
      {!focus && !staff && <BottomNav />}
    </div>
  )
}



