import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, BookOpen, CheckCircle2, Compass, Target } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'

const statusFor = (mastery, attempts) => mastery >= 80 ? 'Mastered' : attempts > 0 ? 'Developing' : 'Not started'

export default function LearningPath() {
  const {profile}=useAuth()
  const [topics, setTopics] = useState(null)
  const [error, setError] = useState('')
  const [diagnostic,setDiagnostic]=useState([])

  useEffect(() => {
    Promise.all([supabase.rpc('my_learning_path'),supabase.from('subjects').select('id,category')]).then(([path,catalog])=>{if(path.error)setError(path.error.message);const allowed=new Set((catalog.data||[]).filter((s)=>!profile?.class_level?.startsWith('SS')||!s.category||s.category===profile.class_category).map((s)=>s.id));setTopics((path.data||[]).filter((t)=>allowed.has(t.subject_id)))})
    supabase.rpc('my_diagnostic_status').then(({data})=>setDiagnostic(data?.results||[]))
  }, [profile?.class_level,profile?.class_category])

  const recommended = useMemo(() => {
    if (!topics?.length) return null
    return [...topics].sort((a, b) => {
      const aBaseline = diagnostic.find((d)=>d.subject_id===a.subject_id)?.percent
      const bBaseline = diagnostic.find((d)=>d.subject_id===b.subject_id)?.percent
      const aPriority = (a.latest_mistakes * 25) + (100 - a.mastery) + (a.attempts ? 0 : 15) + (aBaseline==null?0:(100-aBaseline)*.5)
      const bPriority = (b.latest_mistakes * 25) + (100 - b.mastery) + (b.attempts ? 0 : 15) + (bBaseline==null?0:(100-bBaseline)*.5)
      return bPriority - aPriority
    })[0]
  }, [topics,diagnostic])

  const subjects = useMemo(() => Object.values((topics || []).reduce((groups, topic) => {
    groups[topic.subject_id] ||= { id: topic.subject_id, name: topic.subject_name, topics: [] }
    groups[topic.subject_id].topics.push(topic)
    return groups
  }, {})), [topics])

  return <>
    <header className="learning-path-head"><div><small>Personalised for you</small><h1 className="text-3xl">My Learning Path</h1><p>Build mastery topic by topic. Recommendations adjust as you practise.</p></div><Compass size={42} /></header>
    {error && <div className="card mt-4" role="alert">{error}</div>}
    {topics === null && !error && <p className="mt-4">Building your learning path…</p>}
    {topics?.length === 0 && <div className="card mt-4"><h2>No topics available yet</h2><p>Published questions for your class will appear here.</p></div>}

    {recommended && <section className="recommended-topic mt-4">
      <span><Target size={25} /><small>Recommended next</small></span>
      <h2>{recommended.topic_title}</h2>
      <p>{recommended.subject_name} · Term {recommended.term}{recommended.latest_mistakes ? ` · ${recommended.latest_mistakes} mistake${recommended.latest_mistakes === 1 ? '' : 's'} to revisit` : ''}</p>
      <Link className="btn no-underline" to={`/quiz/${recommended.topic_id}`}>Continue learning <ArrowRight size={18} /></Link>
    </section>}

    <div className="learning-subjects mt-4">
      {subjects.map((subject) => <section className="card learning-subject" key={subject.id}>
        <div className="learning-subject-title"><BookOpen size={22} /><h2>{subject.name}</h2></div>
        <div className="learning-topic-list">
          {subject.topics.map((topic) => {
            const status = statusFor(topic.mastery, topic.attempts)
            return <Link to={`/quiz/${topic.topic_id}`} className="learning-topic no-underline" key={topic.topic_id}>
              <span className={`mastery-state ${status === 'Mastered' ? 'mastered' : status === 'Developing' ? 'developing' : ''}`}>{status === 'Mastered' ? <CheckCircle2 /> : `${topic.mastery}%`}</span>
              <span className="learning-topic-copy"><b>{topic.topic_title}</b><small>Term {topic.term} · {topic.mastered_questions} of {topic.total_questions} questions mastered</small><span className="mastery-track"><i style={{ width: `${topic.mastery}%` }} /></span></span>
              <ArrowRight size={18} />
            </Link>
          })}
        </div>
      </section>)}
    </div>
  </>
}
