import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import { cacheGet, cacheSet, savePool } from '../lib/offline'
import { CLASS_LEVELS } from '../lib/constants'

export default function Home() {
  const { profile } = useAuth()
  const [level, setLevel] = useState(profile?.class_level || 'SS1')
  const [subjects, setSubjects] = useState([])
  const [saving, setSaving] = useState('')

  useEffect(() => {
    supabase.from('subjects').select('id,name,category,topics(id,title,term,class_level,sort_order)').order('name')
      .then(({ data, error }) => {
        if (data && !error) { setSubjects(data); cacheSet('subjects', data) }
        else setSubjects(cacheGet('subjects') || [])
      })
  }, [])

  const shown = subjects
    .filter((s) => !level.startsWith('SS') || !s.category || s.category === profile?.class_category)
    .map((s) => ({
      ...s,
      topics: s.topics.filter((t) => t.class_level === level)
        .sort((a, b) => a.term - b.term || a.sort_order - b.sort_order),
    }))
    .filter((s) => s.topics.length)

  async function saveAll() {
    setSaving('Saving…')
    let n = 0
    for (const s of shown) for (const t of s.topics) if (await savePool(supabase, t.id)) n++
    setSaving(`Saved ${n} topics for offline use.`)
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl">Pick a topic</h2>
        <select className="field" style={{ width: 'auto' }} value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Class level">
          {CLASS_LEVELS.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {shown.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button className="btn btn-ghost" onClick={saveAll} disabled={!navigator.onLine}>Save {level} topics for offline</button>
          {saving && <small role="status">{saving}</small>}
        </div>
      )}
      {shown.length === 0 && <p className="mt-4">No topics for {level} yet. Check back soon.</p>}
      {shown.map((s) => (
        <section key={s.id} className="card mt-4">
          <h3 className="text-xl">{s.name}</h3>
          <div className="mt-2 grid gap-2">
            {s.topics.map((t) => (
              <Link key={t.id} to={`/quiz/${t.id}`} className="btn btn-ghost no-underline">
                {t.title} <small>(Term {t.term})</small>
              </Link>
            ))}
          </div>
          <Link to={`/mock/${s.id}/${level}`} className="btn mt-3 inline-block no-underline">Timed mock exam</Link>
        </section>
      ))}
    </>
  )
}
