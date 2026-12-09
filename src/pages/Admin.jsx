import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { BarChart3, Bell, BookOpen, ClipboardCheck, FileQuestion, Flag, GraduationCap, LayoutDashboard, LogOut, Search, School, Upload, Users } from 'lucide-react'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import { CLASS_LEVELS } from '../lib/constants'
import ImportCsv from './ImportCsv'
import Questions from './admin/Questions'
import Review from './admin/Review'
import Team from './admin/Team'
import Reports from './admin/Reports'

const STAFF = ['contributor', 'reviewer', 'admin']
const TABS = [
  ['dashboard', 'Dashboard', STAFF, LayoutDashboard],
  ['review', 'Review queue', ['reviewer', 'admin'], ClipboardCheck],
  ['reports', 'Question reports', ['reviewer', 'admin'], Flag],
  ['questions', 'Questions', STAFF, FileQuestion],
  ['import', 'Import questions', STAFF, Upload],
  ['topics', 'Subjects & topics', ['admin'], BookOpen],
  ['schools', 'Schools', ['admin'], School],
  ['team', 'Team', ['admin'], Users],
]
const TITLES = {
  dashboard: ['Dashboard', 'A clear view of question-bank activity.'], review: ['Review queue', 'Check questions before they reach students.'],
  questions: ['Questions', 'Create, edit and manage the full question bank.'], reports: ['Question reports', 'Resolve issues raised by learners.'], import: ['Import questions', 'Add many questions from a CSV file.'],
  topics: ['Subjects & topics', 'Organise curriculum coverage.'], schools: ['Schools', 'Manage participating schools.'], team: ['Team', 'Manage staff permissions.'],
}

export default function Admin() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const role = profile?.role
  const tabs = useMemo(() => TABS.filter(([, , who]) => who.includes(role)), [role])
  const [pending, setPending] = useState(0)
  const [search, setSearch] = useState('')
  const countPending = () => {
    if (role === 'reviewer' || role === 'admin') supabase.from('questions').select('id', { count: 'exact', head: true }).eq('status', 'pending').then(({ count }) => setPending(count || 0))
  }
  useEffect(countPending, [role])
  if (!tabs.length) return <p>You need a staff account to see this page.</p>
  const requested = pathname.split('/')[2] || 'dashboard'
  const current = tabs.some(([id]) => id === requested) ? requested : tabs[0][0]
  const open = (id) => navigate(id === 'dashboard' ? '/admin' : `/admin/${id}`)
  const [title, subtitle] = TITLES[current]
  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand"><span><GraduationCap size={20} /></span>StudyQuest</div>
        <nav aria-label="Admin navigation">
          {tabs.map(([id, label, , Icon]) => <button key={id} className={current === id ? 'on' : ''} onClick={() => open(id)}><Icon size={18} /><span>{label}</span>{id === 'review' && pending > 0 && <b>{pending}</b>}</button>)}
        </nav>
        <div className="admin-profile"><div className="admin-avatar">{profile?.display_name?.[0]?.toUpperCase() || 'A'}</div><span><strong>{profile?.display_name || 'Staff member'}</strong><small>{role}</small></span><button className="admin-logout" onClick={() => supabase.auth.signOut()} title="Log out" aria-label="Log out"><LogOut size={18} /></button></div>
      </aside>
      <section className="admin-workspace">
        <header className="admin-topbar"><label><Search size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search questions" /></label><div className="admin-top-actions"><button aria-label="Notifications"><Bell size={19} /></button><button className="admin-signout" onClick={() => supabase.auth.signOut()}><LogOut size={17} /><span>Log out</span></button></div></header>
        <main className="admin-main">
          <div className="admin-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{current !== 'questions' && <button className="admin-primary" onClick={() => open('questions')}>+ Add question</button>}</div>
          {current === 'dashboard' && <Overview pending={pending} onOpen={open} />}
          {current === 'review' && <Review onChange={countPending} />}
          {current === 'reports' && <Reports />}
          {current === 'questions' && <Questions search={search} onChange={countPending} />}
          {current === 'import' && <ImportCsv />}
          {current === 'topics' && <Topics />}
          {current === 'schools' && <Schools />}
          {current === 'team' && <Team />}
        </main>
      </section>
    </div>
  )
}

function Overview({ pending, onOpen }) {
  const [stats, setStats] = useState({ total: 0, students: 0, schools: 0 })
  const [recent, setRecent] = useState([])
  useEffect(() => { (async () => {
    const [total, students, schools, latest] = await Promise.all([
      supabase.from('questions').select('id', { count: 'exact', head: true }), supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
      supabase.from('schools').select('id', { count: 'exact', head: true }).eq('active', true),
      supabase.from('questions').select('id,body,status,created_at,topics(title,class_level)').order('created_at', { ascending: false }).limit(6),
    ])
    setStats({ total: total.count || 0, students: students.count || 0, schools: schools.count || 0 }); setRecent(latest.data || [])
  })() }, [])
  const cards = [[stats.total, 'Total questions', FileQuestion], [stats.students, 'Total students', Users], [pending, 'Awaiting review', ClipboardCheck], [stats.schools, 'Active schools', School]]
  return <><div className="admin-metrics">{cards.map(([value, label, Icon]) => <article key={label}><span><Icon size={19} /></span><small>{label}</small><strong>{value.toLocaleString()}</strong></article>)}</div>
    <section className="admin-panel"><div className="admin-panel-title"><div><h2>Recent questions</h2><p>Latest additions across the question bank</p></div><button onClick={() => onOpen('questions')}>View all</button></div>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Question</th><th>Class / topic</th><th>Status</th><th>Added</th></tr></thead><tbody>{recent.map((q) => <tr key={q.id}><td>{q.body}</td><td>{q.topics?.class_level || '—'} · {q.topics?.title || 'No topic'}</td><td><span className={`status-pill ${q.status}`}>{q.status}</span></td><td>{new Date(q.created_at).toLocaleDateString()}</td></tr>)}{!recent.length && <tr><td colSpan="4">No questions yet.</td></tr>}</tbody></table></div>
    </section></>
}

function Schools() {
  const [rows, setRows] = useState([]), [f, setF] = useState({ name: '', state: '', lga: '' }), [err, setErr] = useState('')
  const load = () => supabase.from('schools').select('*').order('name').then(({ data }) => setRows(data || [])); useEffect(() => { load() }, [])
  async function add(e) { e.preventDefault(); const { error } = await supabase.from('schools').insert(f); setErr(error?.message || ''); if (!error) { setF({ name: '', state: '', lga: '' }); load() } }
  async function toggle(s) { await supabase.from('schools').update({ active: !s.active }).eq('id', s.id); load() }
  return <div className="admin-two-col"><form onSubmit={add} className="admin-panel grid gap-2"><h2>Add a school</h2><input className="field" placeholder="School name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><input className="field" placeholder="State" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} /><input className="field" placeholder="LGA" value={f.lga} onChange={(e) => setF({ ...f, lga: e.target.value })} />{err && <p role="alert">{err}</p>}<button className="btn">Add school</button></form><section className="admin-panel"><h2>All schools</h2>{rows.map((s) => <div key={s.id} className="admin-row"><span><b>{s.name}</b><small>{[s.lga, s.state].filter(Boolean).join(', ')}</small></span><button className="tab" onClick={() => toggle(s)}>{s.active ? 'Hide' : 'Show'}</button></div>)}</section></div>
}

function Topics() {
  const [subjects, setSubjects] = useState([]), [name, setName] = useState(''), [t, setT] = useState({ subject_id: '', class_level: 'SS1', term: 1, title: '' }), [err, setErr] = useState('')
  const load = () => supabase.from('subjects').select('id,name,category,topics(id,title,class_level,term)').order('name').then(({ data }) => setSubjects(data || [])); useEffect(() => { load() }, [])
  async function addSubject(e) { e.preventDefault(); const { error } = await supabase.from('subjects').insert({ name }); setErr(error?.message || ''); if (!error) { setName(''); load() } }
  async function setCategory(id,category){const {error}=await supabase.from('subjects').update({category:category||null}).eq('id',id);setErr(error?.message||'');if(!error)load()}
  async function addTopic(e) { e.preventDefault(); const { error } = await supabase.from('topics').insert({ ...t, term: Number(t.term) }); setErr(error?.message || ''); if (!error) { setT({ ...t, title: '' }); load() } }
  return <div className="admin-two-col"><div><form onSubmit={addSubject} className="admin-panel flex gap-2"><input className="field" placeholder="New subject" required value={name} onChange={(e) => setName(e.target.value)} /><button className="btn">Add</button></form><form onSubmit={addTopic} className="admin-panel mt-3 grid gap-2"><h2>Add a topic</h2><select className="field" required value={t.subject_id} onChange={(e) => setT({ ...t, subject_id: e.target.value })}><option value="">Subject</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><div className="flex gap-2"><select className="field" value={t.class_level} onChange={(e) => setT({ ...t, class_level: e.target.value })}>{CLASS_LEVELS.map((c) => <option key={c}>{c}</option>)}</select><select className="field" value={t.term} onChange={(e) => setT({ ...t, term: e.target.value })}>{[1, 2, 3].map((n) => <option key={n} value={n}>Term {n}</option>)}</select></div><input className="field" placeholder="Topic title" required value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />{err && <p role="alert">{err}</p>}<button className="btn">Add topic</button></form></div><section className="admin-panel"><h2>Curriculum</h2><p className="muted">Questions inherit the category of their subject. Leave a subject as All categories to show it to everyone.</p>{subjects.map((s) => <div className="admin-row subject-category-row" key={s.id}><span><b>{s.name}</b><small>{s.topics.length} topics</small></span><select className="field" aria-label={`${s.name} category`} value={s.category||''} onChange={(e)=>setCategory(s.id,e.target.value)}><option value="">All categories</option><option value="sciences">Sciences</option><option value="arts">Arts</option><option value="commercial">Commercial</option></select></div>)}</section></div>
}
