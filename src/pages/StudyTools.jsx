import { useEffect, useMemo, useState } from 'react'
import { BookMarked, BookOpen, ChevronDown, ChevronUp, Layers3, Plus, Search, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import RichText from '../components/RichText'
import QImage from '../components/QImage'

export default function StudyTools() {
  const { session, profile } = useAuth()
  const [tab, setTab] = useState('revision')
  const [topics, setTopics] = useState([])
  const [bookmarks, setBookmarks] = useState([])
  const [cards, setCards] = useState([])
  const [query, setQuery] = useState('')
  const [openTopic, setOpenTopic] = useState(null)
  const [flipped, setFlipped] = useState(null)
  const [form, setForm] = useState({ topic_id: '', front: '', back: '' })
  const [error, setError] = useState('')

  async function loadTools() {
    const [topicResult, bookmarkResult, cardResult] = await Promise.all([
      supabase.from('topics').select('id,title,term,class_level,summary,learning_objectives,key_points,subjects(name)').eq('class_level', profile.class_level).order('term').order('sort_order'),
      supabase.from('question_bookmarks').select('question_id,note,created_at,questions(id,body,topic_id,image_url,image_alt,topics(title,subjects(name)))').eq('user_id', session.user.id).order('created_at', { ascending: false }),
      supabase.from('flashcards').select('id,topic_id,front,back,updated_at,topics(title,subjects(name))').eq('user_id', session.user.id).order('updated_at', { ascending: false }),
    ])
    const loadError = topicResult.error || bookmarkResult.error || cardResult.error
    if (loadError) setError(loadError.message)
    setTopics(topicResult.data || [])
    setBookmarks(bookmarkResult.data || [])
    setCards(cardResult.data || [])
  }

  useEffect(() => { if (profile && session) loadTools() }, [profile?.class_level, session?.user?.id])

  const shownTopics = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return topics.filter((topic) => !needle || `${topic.subjects?.name || ''} ${topic.title} ${topic.summary || ''} ${(topic.key_points || []).join(' ')}`.toLowerCase().includes(needle))
  }, [topics, query])

  async function addCard(event) {
    event.preventDefault(); setError('')
    const { error: saveError } = await supabase.from('flashcards').insert({
      user_id: session.user.id,
      topic_id: form.topic_id || null,
      front: form.front.trim(),
      back: form.back.trim(),
    })
    if (saveError) return setError(saveError.message)
    setForm({ topic_id: form.topic_id, front: '', back: '' })
    loadTools()
  }

  async function removeCard(id) {
    if (!window.confirm('Delete this flashcard?')) return
    const { error: deleteError } = await supabase.from('flashcards').delete().eq('id', id).eq('user_id', session.user.id)
    if (deleteError) setError(deleteError.message)
    else setCards((current) => current.filter((card) => card.id !== id))
  }

  async function removeBookmark(questionId) {
    const { error: deleteError } = await supabase.from('question_bookmarks').delete().eq('user_id', session.user.id).eq('question_id', questionId)
    if (deleteError) setError(deleteError.message)
    else setBookmarks((current) => current.filter((item) => item.question_id !== questionId))
  }

  return <>
    <header className="study-tools-head"><div><small>Your revision space</small><h1 className="text-3xl">Study Tools</h1><p>Find lesson notes, save difficult questions and make flashcards.</p></div><Layers3 size={42} /></header>
    <nav className="study-tabs mt-4" aria-label="Study tools">
      <button className={tab === 'revision' ? 'on' : ''} onClick={() => setTab('revision')}><BookOpen />Revision</button>
      <button className={tab === 'bookmarks' ? 'on' : ''} onClick={() => setTab('bookmarks')}><BookMarked />Saved <span>{bookmarks.length}</span></button>
      <button className={tab === 'flashcards' ? 'on' : ''} onClick={() => setTab('flashcards')}><Layers3 />Flashcards <span>{cards.length}</span></button>
    </nav>
    {error && <div className="card mt-3" role="alert">{error}</div>}

    {tab === 'revision' && <section className="mt-4">
      <label className="study-search"><Search size={19} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search subjects, topics or key points" /></label>
      <div className="revision-list mt-3">
        {shownTopics.map((topic) => {
          const open = openTopic === topic.id
          return <article className="card revision-card" key={topic.id}>
            <button type="button" onClick={() => setOpenTopic(open ? null : topic.id)} aria-expanded={open}>
              <span><small>{topic.subjects?.name} · Term {topic.term}</small><b>{topic.title}</b></span>{open ? <ChevronUp /> : <ChevronDown />}
            </button>
            {open && <div className="revision-content">
              <div className="revision-summary"><RichText text={topic.summary || `Review the main ideas in ${topic.title}, then practise the topic to check your understanding.`} /></div>
              {(topic.learning_objectives || []).length > 0 && <section><h3>What you should know</h3><ul>{topic.learning_objectives.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
              {(topic.key_points || []).length > 0 && <section><h3>Key points and formulas</h3><ul>{topic.key_points.map((item, index) => <li key={index}><RichText text={item} /></li>)}</ul></section>}
              <Link className="btn no-underline" to={`/quiz/${topic.id}`}>Practise this topic</Link>
            </div>}
          </article>
        })}
        {shownTopics.length === 0 && <div className="card">No revision topics match your search.</div>}
      </div>
    </section>}

    {tab === 'bookmarks' && <section className="bookmark-list mt-4">
      {bookmarks.length === 0 && <div className="card study-empty"><BookMarked size={40} /><h2>No saved questions</h2><p>Tap “Save question” during a practice quiz to collect difficult questions here.</p><Link className="btn no-underline" to="/practice">Start practising</Link></div>}
      {bookmarks.map((item) => {
        const question = item.questions
        return question && <article className="card bookmark-card" key={item.question_id}>
          <small>{question.topics?.subjects?.name} · {question.topics?.title}</small>
          <h2><RichText text={question.body} /></h2><QImage q={question} />
          <div className="bookmark-actions"><Link className="btn btn-ghost no-underline" to={`/quiz/${question.topic_id}`}>Practise topic</Link><button className="tab danger" onClick={() => removeBookmark(item.question_id)}><Trash2 size={16} /> Remove</button></div>
        </article>
      })}
    </section>}

    {tab === 'flashcards' && <section className="mt-4">
      <form className="card flashcard-form" onSubmit={addCard}>
        <h2>Create a flashcard</h2>
        <select className="field" value={form.topic_id} onChange={(event) => setForm({ ...form, topic_id: event.target.value })}><option value="">General revision</option>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.subjects?.name}: {topic.title}</option>)}</select>
        <textarea className="field" rows="2" maxLength="300" required placeholder="Front: question, word or formula" value={form.front} onChange={(event) => setForm({ ...form, front: event.target.value })} />
        <textarea className="field" rows="3" maxLength="1000" required placeholder="Back: answer or explanation" value={form.back} onChange={(event) => setForm({ ...form, back: event.target.value })} />
        <button className="btn" disabled={!navigator.onLine}><Plus size={18} /> Add flashcard</button>
      </form>
      <div className="flashcard-grid mt-4">
        {cards.map((card) => <article className={`personal-flashcard${flipped === card.id ? ' flipped' : ''}`} key={card.id}>
          <button type="button" onClick={() => setFlipped(flipped === card.id ? null : card.id)}>
            <small>{card.topics?.subjects?.name || 'My flashcard'}{card.topics?.title ? ` · ${card.topics.title}` : ''}</small>
            <div className="flashcard-face"><span>{flipped === card.id ? 'Answer' : 'Question'}</span><RichText text={flipped === card.id ? card.back : card.front} /></div>
            <em>Tap to {flipped === card.id ? 'see question' : 'reveal answer'}</em>
          </button>
          <button className="flashcard-delete" onClick={() => removeCard(card.id)} aria-label="Delete flashcard"><Trash2 size={17} /></button>
        </article>)}
      </div>
      {cards.length === 0 && <div className="card study-empty mt-4"><Layers3 size={40} /><h2>Create your first flashcard</h2><p>Use short questions and clear answers for effective revision.</p></div>}
    </section>}
  </>
}