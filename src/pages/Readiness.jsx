import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, BarChart3, BookOpen, CheckCircle2, ClipboardCheck, Target, TrendingUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import CountUp from '../components/CountUp'
import { useAuth } from '../auth'

const band = (score) => score >= 80 ? ['Exam ready', 'ready'] : score >= 60 ? ['Getting close', 'close'] : score > 0 ? ['Building', 'building'] : ['Not started', 'new']
const advice = (s) => !s.answered ? 'Start with one topic quiz to establish your baseline.'
  : s.coverage < 50 ? 'Explore more topics so your score represents the full subject.'
  : s.mastery < 60 ? 'Review mistakes and repeat weak topics to strengthen recall.'
  : (s.mock_accuracy ?? s.accuracy) < 70 ? 'Take a timed mock to practise under pressure.'
  : 'Keep your skills fresh with spaced reviews and regular mock exams.'

export default function Readiness() {
  const {profile}=useAuth()
  const [subjects, setSubjects] = useState(null)
  const [error, setError] = useState('')
  const [diagnostic,setDiagnostic]=useState(null)
  useEffect(() => {
    Promise.all([supabase.rpc('my_exam_readiness_with_diagnostics'),supabase.from('subjects').select('id,category')]).then(([report,catalog])=>{if(report.error)setError(report.error.message);const allowed=new Set((catalog.data||[]).filter((s)=>!profile?.class_level?.startsWith('SS')||!s.category||s.category===profile.class_category).map((s)=>s.id));setSubjects((report.data||[]).filter((s)=>allowed.has(s.subject_id)))})
    supabase.rpc('my_diagnostic_status').then(({data})=>setDiagnostic(data))
  }, [profile?.class_level,profile?.class_category])
  const overall = useMemo(() => subjects?.length ? Math.round(subjects.reduce((n, s) => n + s.readiness, 0) / subjects.length) : 0, [subjects])

  return <>
    <header className="readiness-head">
      <div><small>Personal performance report</small><h1>Exam Readiness</h1><p>See what is improving, what needs attention, and where to practise next.</p></div>
      <div className="readiness-overall"><Target /><b><CountUp value={overall} suffix="%" /></b><small>Overall readiness</small></div>
    </header>
    <p className="readiness-note">Readiness combines answer accuracy (50%), question mastery (35%), and curriculum coverage (15%). Mock accuracy replaces general accuracy when mock results are available.</p>
    {diagnostic?.due&&<div className="diagnostic-readiness mt-4"><ClipboardCheck size={24}/><span><b>{diagnostic.completed?'Your reassessment is due':'Establish your baseline'}</b><small>A short diagnostic makes this report useful before you have completed many quizzes.</small></span><Link className="btn no-underline" to="/diagnostic">Take assessment</Link></div>}
    {error && <div className="card mt-4" role="alert">{error}</div>}
    {subjects === null && !error && <p className="mt-4">Calculating your readiness…</p>}
    {subjects?.length === 0 && <div className="card mt-4"><h2>No subjects available yet</h2><p>Published questions for your class will appear here.</p></div>}
    <div className="readiness-grid mt-4">
      {(subjects || []).map((subject) => {
        const [label, state] = band(subject.readiness)
        const weak = subject.topics?.[0]
        return <article className="card readiness-card" key={subject.subject_id}>
          <div className="readiness-title"><span><BookOpen /><b>{subject.subject_name}</b></span><em className={state}>{label}</em></div>
          <div className="readiness-score"><div className="readiness-ring" style={{ '--score': subject.readiness }}><b><CountUp value={subject.readiness} suffix="%" /></b></div><div><small>Readiness score</small><p>{advice(subject)}</p></div></div>
          <div className="readiness-metrics">
            <span><b>{subject.accuracy}%</b><small>Accuracy</small></span>
            <span><b>{subject.mastery}%</b><small>Mastery</small></span>
            <span><b>{subject.coverage}%</b><small>Coverage</small></span>
            <span><b>{subject.mock_accuracy == null ? '—' : subject.mock_accuracy + '%'}</b><small>Mock</small></span>
          </div>
          {subject.diagnostic_accuracy!=null&&<p className="diagnostic-baseline">Latest diagnostic baseline: <b>{subject.diagnostic_accuracy}%</b></p>}
          {subject.trend?.length > 0 && <div className="readiness-trend"><span><TrendingUp size={18} /> Recent scores</span><div>{subject.trend.map((point, n) => <i key={n} title={point.percent + '%'} style={{ height: Math.max(8, point.percent) + '%' }} />)}</div></div>}
          {weak && <div className="readiness-focus"><Target size={19} /><span><small>Recommended focus</small><b>{weak.title}</b><em>{weak.unresolved_mistakes ? weak.unresolved_mistakes + ' unresolved mistakes' : weak.accuracy + '% accuracy'}</em></span></div>}
          <div className="readiness-actions">
            {weak && <Link className="btn no-underline" to={'/quiz/' + weak.id}>Practise focus <ArrowRight size={17} /></Link>}
            <Link className="btn btn-ghost no-underline" to={'/practice?s=' + subject.subject_id}><BarChart3 size={17} /> Subject practice</Link>
          </div>
        </article>
      })}
    </div>
    <section className="card readiness-how mt-4"><CheckCircle2 /><div><h2>How to improve</h2><p>Complete new topics for coverage, revisit missed questions for mastery, and use mock exams to measure exam-speed accuracy.</p></div></section>
  </>
}
