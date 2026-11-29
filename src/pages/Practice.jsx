import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, BookOpen, ChevronRight } from 'lucide-react'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import { cacheGet, cacheSet, savePool } from '../lib/offline'
import { CLASS_LEVELS } from '../lib/constants'

export default function Practice() {
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const only = params.get('s')
  const [level, setLevel] = useState(profile?.class_level || 'SS1')
  const [subjects, setSubjects] = useState([])
  const [saving, setSaving] = useState('')

  useEffect(() => {
    supabase.from('subjects').select('id,name,topics(*)').order('name')
      .then(({ data, error }) => {
        if (data && !error) { setSubjects(data); cacheSet('subjects', data) }
        else setSubjects(cacheGet('subjects') || [])
      })
  }, [])

  const availableSubjects = subjects
    .map((subject) => ({
      ...subject,
      topics: subject.topics.filter((topic) => topic.class_level === level)
        .sort((a, b) => a.term - b.term || a.sort_order - b.sort_order),
    }))
    .filter((subject) => subject.topics.length)
  const selectedSubject = availableSubjects.find((subject) => subject.id === only)

  async function saveAll() {
    if (!selectedSubject) return
    setSaving('Saving…')
    let saved = 0
    for (const topic of selectedSubject.topics) {
      if (await savePool(supabase, topic.id)) saved += 1
    }
    setSaving(`Saved ${saved} topics for offline use.`)
  }

  function chooseSubject(id) {
    setSaving('')
    setParams({ s: id })
  }

  function showSubjects() {
    setSaving('')
    setParams({})
  }

  return <>
    <div className="flex items-center justify-between gap-3">
      <h1 className="text-3xl">Practice</h1>
      <select className="field" style={{ width: 'auto' }} value={level} onChange={(event) => { setLevel(event.target.value); setSaving('') }} aria-label="Class level">
        {CLASS_LEVELS.map((classLevel) => <option key={classLevel}>{classLevel}</option>)}
      </select>
    </div>

    {!selectedSubject && <>
      <div className="practice-step mt-4">
        <small>Step 1 of 2</small>
        <h2 className="text-2xl">Choose a subject</h2>
        <p>Select a subject to see its available topics.</p>
      </div>
      {availableSubjects.length === 0
        ? <p className="mt-4">No subjects with topics for {level} yet. Check back soon.</p>
        : <div className="subject-picker mt-4">
          {availableSubjects.map((subject) => <button key={subject.id} type="button" className="subject-pick-card" onClick={() => chooseSubject(subject.id)}>
            <span className="subject-pick-icon"><BookOpen size={24} /></span>
            <span><b>{subject.name}</b><small>{subject.topics.length} topic{subject.topics.length === 1 ? '' : 's'}</small></span>
            <ChevronRight size={20} />
          </button>)}
        </div>}
    </>}

    {selectedSubject && <section className="mt-4">
      <button className="topic-back" type="button" onClick={showSubjects}><ArrowLeft size={18} /> All subjects</button>
      <div className="practice-step mt-3">
        <small>Step 2 of 2</small>
        <h2 className="text-2xl">{selectedSubject.name}</h2>
        <p>Choose a topic to review its lesson and begin the quiz.</p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn btn-ghost" onClick={saveAll} disabled={!navigator.onLine}>Save {selectedSubject.name} for offline</button>
        {saving && <small role="status">{saving}</small>}
      </div>
      <div className="topic-picker mt-4">
        {selectedSubject.topics.map((topic) => <Link key={topic.id} to={`/quiz/${topic.id}`} className="topic-pick-row no-underline">
          <span><b>{topic.title}</b><small>Term {topic.term}</small></span><ChevronRight size={18} />
        </Link>)}
      </div>
      <Link to={`/mock/${selectedSubject.id}/${level}`} className="btn mt-4 inline-block no-underline">Timed mock exam</Link>
    </section>}
  </>
}