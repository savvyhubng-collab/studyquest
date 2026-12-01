import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Atom, BarChart3, Bell, BookOpen, CalendarCheck2, Calculator, CheckCircle2, ChevronRight, ClipboardCheck, Clock, Compass, FlaskConical, Flame, Globe, GraduationCap, Layers3, PenLine, RefreshCw, Shapes, Star, Timer, Trophy } from 'lucide-react'
import { levelFor, levelStart, titleFor, useAuth, XP_PER_LEVEL } from '../auth'
import { supabase } from '../lib/supabase'
import { cacheGet, cacheSet } from '../lib/offline'
import { ago } from '../lib/time'
import { APP_NAME } from '../lib/constants'
import Avatar from '../components/Avatar'
import LevelShield from '../components/LevelShield'
import CountUp from '../components/CountUp'

const heroFiles = import.meta.glob('../assets/hero.*', { eager: true, query: '?url', import: 'default' })
const heroUrl = Object.values(heroFiles)[0]

const TILES = [
  { bg: '#e3d4fc', fg: '#5a2efc' }, { bg: '#e4fae1', fg: '#0b9652' },
  { bg: '#c8defd', fg: '#1d5fd1' }, { bg: '#fee1c2', fg: '#d9701a' },
]
const subjectIcon = (n) => /math/i.test(n) ? Calculator : /english|lang/i.test(n) ? PenLine : /science|bio|chem|phys/i.test(n) ? FlaskConical : /social|geo|hist|civic/i.test(n) ? Globe : Shapes
const actIcon = { quiz: [CheckCircle2, '#0b9652'], mock: [Timer, '#5a2efc'], badge: [Star, '#ffc233'], level: [BarChart3, '#5a2efc'] }

export default function Dashboard() {
  const { profile, stats } = useAuth()
  const [d, setD] = useState(() => cacheGet('dash'))
  const [diagnostic,setDiagnostic]=useState(null)
  const xp = stats?.total_xp ?? 0

  useEffect(() => {
    if (!navigator.onLine) return
    supabase.rpc('my_dashboard').then(({ data, error }) => {
      if (!error && data) { setD(data); cacheSet('dash', data) }
    })
  }, [xp])
  useEffect(()=>{ if(navigator.onLine)supabase.rpc('my_diagnostic_status').then(({data})=>setDiagnostic(data)) },[])

  const level = levelFor(xp)
  const inLevel = xp - levelStart(level)
  const next = d?.next_topic
  const latest = d?.activity?.[0]?.created_at
  const unseen = latest && latest > (cacheGet('seen') || '')
  const top = d?.top || []
  const hasMe = top.some((r) => r.is_me)

  return (
    <>
      <header className="topbar">
        <Link to="/" className="logo">
          <GraduationCap size={40} color="#3310a5" strokeWidth={2.2} />
          <span><b>Study<span>Quest</span></b><small>Learn. Practise. Excel.</small></span>
        </Link>
        <div className="flex items-center gap-2">
          <Link to="/activity" className="bell" aria-label="Notifications"><Bell size={24} />{unseen && <i />}</Link>
          <Link to="/settings" className="me"><Avatar id={profile?.avatar} name={profile?.display_name} accessory={profile?.avatar_accessory} size={40} /><span>{profile?.display_name}</span></Link>
        </div>
      </header>

      <section className="hero">
        <h1>Welcome back, {profile?.display_name}!</h1>
        <p>Keep going. You're doing great!</p>
        <Link className="hero-btn" to={next ? `/quiz/${next.id}` : '/practice'}>Continue Your Quest <ChevronRight size={18} /></Link>
        {heroUrl ? <img src={heroUrl} alt="" className="hero-img" /> : <Star className="hero-star" />}
      </section>
      {diagnostic?.due&&<section className="diagnostic-callout"><ClipboardCheck size={32}/><div><b>{diagnostic.completed?'Time to check your progress':'Start with a quick diagnostic'}</b><small>{diagnostic.completed?'Reassess your strengths and refresh your recommendations.':'Find your strong subjects and build a Learning Path around the topics that need attention.'}</small></div><Link className="btn no-underline" to="/diagnostic">{diagnostic.completed?'Reassess now':'Start assessment'} <ArrowRight size={17}/></Link></section>}

      <section className="stats">
        <div className="card lvl">
          <LevelShield level={level} />
          <div className="xp">
            <b className="display" style={{ fontSize: '1.15rem' }}>{titleFor(level)}</b>
            <div style={{ fontWeight: 800 }}><CountUp value={inLevel} /> / {XP_PER_LEVEL.toLocaleString()} XP</div>
            <div className="bar mt-1"><i style={{ width: `${(inLevel / XP_PER_LEVEL) * 100}%` }} /></div>
          </div>
          <div className="streak">
            <Flame size={38} color="#ff8a1f" fill="#ff8a1f" />
            <div><small style={{ fontWeight: 700 }}>Day Streak</small><div className="display" style={{ fontSize: '1.15rem' }}>{stats?.current_streak ?? 0} {stats?.current_streak === 1 ? 'Day' : 'Days'}</div></div>
          </div>
        </div>
        <div className="points">
          <Trophy size={26} color="#ffc233" fill="#ffc233" />
          <small style={{ fontWeight: 700 }}>Total Points</small>
          <b><CountUp value={xp} /></b>
        </div>
      </section>

      <div className="learning-shortcuts">
        <Link to="/daily-plan" className="learning-shortcut daily no-underline">
          <span><CalendarCheck2 size={23} /><span><b>Daily Plan</b><small>Complete today's reviews</small></span></span><ArrowRight size={20} />
        </Link>
        <Link to="/quests" className="learning-shortcut quests no-underline"><span><Trophy size={23}/><span><b>Quests & rewards</b><small>Daily challenges and unlocks</small></span></span><ArrowRight size={20}/></Link>
        <Link to="/study-tools" className="learning-shortcut tools no-underline">
          <span><Layers3 size={23} /><span><b>Study Tools</b><small>Notes, saved questions and flashcards</small></span></span><ArrowRight size={20} />
        </Link>
        <Link to="/learning-path" className="learning-shortcut no-underline">
          <span><Compass size={23} /><span><b>My Learning Path</b><small>See what to learn next</small></span></span><ArrowRight size={20} />
        </Link>
        <Link to="/readiness" className="learning-shortcut readiness no-underline">
          <span><BarChart3 size={23} /><span><b>Exam Readiness</b><small>Accuracy, mastery and weak topics</small></span></span><ArrowRight size={20} />
        </Link>
        <Link to="/mistakes" className="mistake-shortcut no-underline">
          <span><RefreshCw size={23} /><span><b>Review my mistakes</b><small>Turn difficult questions into strengths</small></span></span><ArrowRight size={20} />
        </Link>
      </div>

      <div className="sec">
        <h2><BookOpen size={22} color="#5a2efc" /> Subjects</h2>
        <Link to="/practice">View All <ArrowRight size={16} /></Link>
      </div>
      {d && d.subjects.length === 0 && <p>No subjects for {profile?.class_level} yet. Check back soon.</p>}
      <div className="tiles">
        {(d?.subjects || []).map((s, n) => {
          const t = TILES[n % TILES.length], Icon = subjectIcon(s.name)
          return (
            <Link key={s.id} to={`/practice?s=${s.id}`} className="tile" style={{ background: t.bg }}>
              <Icon size={34} color={t.fg} />
              <b>{s.name}</b>
              <small style={{ color: t.fg }}>{s.mastery}% Mastery</small>
              <span className="go"><ArrowRight size={14} color={t.fg} /></span>
            </Link>
          )
        })}
      </div>

      <div className="duo">
        <section className="card">
          <div className="head"><h2><Clock size={20} color="#5a2efc" /> Recent Activity</h2><Link to="/activity">View All</Link></div>
          {(d?.activity || []).length === 0 && <p>Finish a quiz to see your activity here.</p>}
          {(d?.activity || []).map((a, n) => {
            const [Icon, color] = actIcon[a.kind] || actIcon.quiz
            return (
              <div key={n} className="row">
                <Icon size={26} color={color} fill={a.kind === 'badge' ? color : 'none'} />
                <div className="grow"><div style={{ fontWeight: 700 }}>{a.title}</div><small>{ago(a.created_at)}</small></div>
                {a.xp > 0 && <span className="xp-plus"><CountUp value={a.xp} prefix="+" suffix=" XP" /></span>}
              </div>
            )
          })}
        </section>

        <section className="card">
          <div className="head"><h2><Trophy size={20} color="#ffc233" fill="#ffc233" /> Top Learners</h2><Link to="/leaderboard">See Leaderboard</Link></div>
          {top.map((r) => (
            <div key={r.pos} className={'row ' + (r.is_me ? 'me-row' : '')}>
              <span className={'pos p' + r.pos}>{r.pos}</span>
              <Avatar id={r.avatar} name={r.display_name} size={36} />
              <div className="grow" style={{ fontWeight: r.is_me ? 800 : 700 }}>{r.is_me ? `You (${r.display_name})` : r.display_name}</div>
              <span className="pts"><CountUp value={r.total_xp} suffix=" pts" /></span>
            </div>
          ))}
          {d && !hasMe && <p className="mt-2">Finish a quiz to join the leaderboard.</p>}
        </section>
      </div>
    </>
  )
}
