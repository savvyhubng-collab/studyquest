import { useEffect, useState } from 'react'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import { CLASS_LEVELS } from '../lib/constants'
import ImportCsv from './ImportCsv'
import Questions from './admin/Questions'
import Review from './admin/Review'
import Team from './admin/Team'

const STAFF = ['contributor', 'reviewer', 'admin']
const TABS = [
  ['review', 'Review', ['reviewer', 'admin']],
  ['questions', 'Questions', STAFF],
  ['import', 'Import', STAFF],
  ['topics', 'Topics', ['admin']],
  ['schools', 'Schools', ['admin']],
  ['team', 'Team', ['admin']],
]

export default function Admin() {
  const { profile } = useAuth()
  const role = profile?.role
  const tabs = TABS.filter(([, , who]) => who.includes(role))
  const [tab, setTab] = useState(null)
  const [pending, setPending] = useState(0)

  const countPending = () => {
    if (role === 'reviewer' || role === 'admin')
      supabase.from('questions').select('id', { count: 'exact', head: true }).eq('status', 'pending').then(({ count }) => setPending(count || 0))
  }
  useEffect(countPending, [role])

  if (!tabs.length) return <p>You need a staff account to see this page.</p>
  const current = tab || tabs[0][0]
  return (
    <>
      <h1 className="text-3xl mb-3">Question bank</h1>
      <div className="flex flex-wrap gap-2">
        {tabs.map(([id, label]) => (
          <button key={id} className={'tab ' + (current === id ? 'on' : '')} onClick={() => setTab(id)}>
            {label}{id === 'review' && pending > 0 ? ` (${pending})` : ''}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {current === 'review' && <Review onChange={countPending} />}
        {current === 'questions' && <Questions onChange={countPending} />}
        {current === 'import' && <ImportCsv />}
        {current === 'topics' && <Topics />}
        {current === 'schools' && <Schools />}
        {current === 'team' && <Team />}
      </div>
    </>
  )
}

function Schools() {
  const [rows, setRows] = useState([])
  const [f, setF] = useState({ name: '', state: '', lga: '' })
  const [err, setErr] = useState('')
  const load = () => supabase.from('schools').select('*').order('name').then(({ data }) => setRows(data || []))
  useEffect(() => { load() }, [])

  async function add(e) {
    e.preventDefault()
    const { error } = await supabase.from('schools').insert(f)
    setErr(error?.message || '')
    if (!error) { setF({ name: '', state: '', lga: '' }); load() }
  }
  async function toggle(s) { await supabase.from('schools').update({ active: !s.active }).eq('id', s.id); load() }

  return (
    <>
      <form onSubmit={add} className="card grid gap-2">
        <h3 className="text-xl">Add a school</h3>
        <input className="field" placeholder="School name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className="field" placeholder="State" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} />
        <input className="field" placeholder="LGA" value={f.lga} onChange={(e) => setF({ ...f, lga: e.target.value })} />
        {err && <p role="alert">{err}</p>}
        <button className="btn">Add school</button>
      </form>
      <div className="mt-4 grid gap-2">
        {rows.map((s) => (
          <div key={s.id} className="card flex items-center justify-between gap-2">
            <span><b>{s.name}</b><br /><small>{[s.lga, s.state].filter(Boolean).join(', ')}</small></span>
            <button className="tab" onClick={() => toggle(s)}>{s.active ? 'Hide' : 'Show'}</button>
          </div>
        ))}
      </div>
    </>
  )
}

function Topics() {
  const [subjects, setSubjects] = useState([])
  const [name, setName] = useState('')
  const [t, setT] = useState({ subject_id: '', class_level: 'SS1', term: 1, title: '' })
  const [err, setErr] = useState('')
  const load = () => supabase.from('subjects').select('id,name,topics(id,title,class_level,term)').order('name')
    .then(({ data }) => setSubjects(data || []))
  useEffect(() => { load() }, [])

  async function addSubject(e) {
    e.preventDefault()
    const { error } = await supabase.from('subjects').insert({ name })
    setErr(error?.message || ''); if (!error) { setName(''); load() }
  }
  async function addTopic(e) {
    e.preventDefault()
    const { error } = await supabase.from('topics').insert({ ...t, term: Number(t.term) })
    setErr(error?.message || ''); if (!error) { setT({ ...t, title: '' }); load() }
  }

  return (
    <>
      <form onSubmit={addSubject} className="card flex gap-2">
        <input className="field" placeholder="New subject, e.g. Mathematics" required value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn">Add</button>
      </form>
      <form onSubmit={addTopic} className="card mt-3 grid gap-2">
        <h3 className="text-xl">Add a topic</h3>
        <select className="field" required value={t.subject_id} onChange={(e) => setT({ ...t, subject_id: e.target.value })}>
          <option value="">Subject</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <div className="flex gap-2">
          <select className="field" value={t.class_level} onChange={(e) => setT({ ...t, class_level: e.target.value })}>
            {CLASS_LEVELS.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className="field" value={t.term} onChange={(e) => setT({ ...t, term: e.target.value })}>
            {[1, 2, 3].map((n) => <option key={n} value={n}>Term {n}</option>)}
          </select>
        </div>
        <input className="field" placeholder="Topic title (from the curriculum)" required value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />
        {err && <p role="alert">{err}</p>}
        <button className="btn">Add topic</button>
      </form>
      {subjects.map((s) => (
        <p key={s.id} className="mt-3"><b>{s.name}</b>: {s.topics.length} topics</p>
      ))}
    </>
  )
}
