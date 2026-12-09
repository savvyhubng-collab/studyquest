import { useEffect, useState } from 'react'
import { useAuth } from '../../auth'
import { supabase } from '../../lib/supabase'
import { uploadQuestionImage } from '../../lib/image'
import RichText from '../../components/RichText'
import QImage from '../../components/QImage'

const ids = ['a', 'b', 'c', 'd']
const blank = { topic_id: '', question_type: 'single', body: '', opts: ['', '', '', ''], matches: ['', '', '', ''], passage_text: '', passage_group: '', correct: 'a', accepted: '', tolerance: '0', explanation: '', image_url: '', image_alt: '' }
const STATUS = { draft: 'Draft', pending: 'In review', published: 'Published', archived: 'Archived' }
const PAGE_SIZE = 20

export default function Questions({ onChange, search = '' }) {
  const { session, profile } = useAuth()
  const uid = session.user.id
  const isAdmin = profile.role === 'admin'
  const canReview = isAdmin || profile.role === 'reviewer'
  const [topics, setTopics] = useState([])
  const [list, setList] = useState([])
  const [filter, setFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [levelFilter, setLevelFilter] = useState('all')
  const [subjectFilter, setSubjectFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loadingList, setLoadingList] = useState(false)
  const [mine, setMine] = useState(!canReview)
  const [q, setQ] = useState(blank)
  const [editing, setEditing] = useState(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [history, setHistory] = useState(null)
  const [images, setImages] = useState([])
  const [showImages, setShowImages] = useState(false)

  const load = () => {
    setLoadingList(true)
    let r = supabase.from('questions').select('id,body,question_type,status,review_note,created_by,performance_difficulty,performance_attempts,performance_accuracy,topics(title,class_level,subject_id,subjects(name,category))', { count: 'exact' })
      .order('created_at', { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
    if (mine) r = r.eq('created_by', uid)
    if (filter !== 'all') r = r.eq('status', filter)
    if (typeFilter !== 'all') r = r.eq('question_type', typeFilter)
    if (search.trim()) r = r.ilike('body', `%${search.trim()}%`)
    const matchingTopics = topics.filter((t) => (levelFilter === 'all' || t.class_level === levelFilter) && (subjectFilter === 'all' || t.subject_id === subjectFilter) && (categoryFilter === 'all' || (categoryFilter === 'uncategorised' ? !t.subjects?.category : t.subjects?.category === categoryFilter))).map((t) => t.id)
    if ((levelFilter !== 'all' || subjectFilter !== 'all' || categoryFilter !== 'all') && matchingTopics.length) r = r.in('topic_id', matchingTopics)
    else if ((levelFilter !== 'all' || subjectFilter !== 'all' || categoryFilter !== 'all') && !matchingTopics.length) { setList([]);setTotal(0);setLoadingList(false);return }
    r.then(({ data, count, error }) => { if (error) setErr(error.message);setList(data || []);setTotal(count || 0);setLoadingList(false) })
  }
  useEffect(() => {
    supabase.from('topics').select('id,title,class_level,subject_id,subjects(name,category)').order('title').then(({ data }) => setTopics(data || []))
    supabase.from('question_images').select('id,url,alt_text,file_name').order('created_at', { ascending: false }).limit(60).then(({ data }) => setImages(data || []))
  }, [])
  useEffect(() => { setPage(1) }, [mine, filter, typeFilter, levelFilter, subjectFilter, categoryFilter, search])
  useEffect(load, [mine, filter, typeFilter, levelFilter, subjectFilter, categoryFilter, search, page, topics])

  async function edit(x) {
    const [{ data: full }, { data: ans }] = await Promise.all([
      supabase.from('questions').select('topic_id,question_type,body,options,match_choices,passage_text,passage_group,image_url,image_alt').eq('id', x.id).single(),
      supabase.from('question_answers').select('correct_id,acceptable_answers,numeric_tolerance,explanation').eq('question_id', x.id).maybeSingle(),
    ])
    setEditing(x.id); setErr(''); setMsg('')
    setQ({ topic_id: full.topic_id, question_type: full.question_type || 'single', body: full.body, opts: ids.map((id) => full.options.find((o) => o.id === id)?.text || ''), matches: ids.map((_, n) => full.match_choices?.[n]?.text || ''), passage_text: full.passage_text || '', passage_group: full.passage_group || '',
      correct: ans?.correct_id || 'a', accepted: (ans?.acceptable_answers || []).join('\n'), tolerance: String(ans?.numeric_tolerance ?? 0), explanation: ans?.explanation || '',
      image_url: full.image_url || '', image_alt: full.image_alt || '' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function changeType(questionType) {
    if (questionType === 'true_false') setQ({ ...q, question_type: questionType, opts: ['True', 'False', '', ''], correct: 'a' })
    else setQ({ ...q, question_type: questionType, opts: q.question_type === 'true_false' ? ['', '', '', ''] : q.opts, correct: 'a' })
  }

  function toggleCorrect(id) {
    const selected = q.correct.split(',').filter(Boolean)
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]
    setQ({ ...q, correct: next.sort().join(',') })
  }

  async function pickImage(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setErr(''); setUploading(true)
    try {
      const url = await uploadQuestionImage(file, uid)
      setQ((p) => ({ ...p, image_url: url }))
      const { data } = await supabase.from('question_images').insert({ url, file_name: file.name, uploaded_by: uid }).select('id,url,alt_text,file_name').single()
      if (data) setImages((current) => [data, ...current])
    } catch (x) { setErr(x.message) }
    setUploading(false)
  }

  // after: 'draft' | 'submit' | 'publish' (publish is admin only)
  async function save(after) {
    if (saving) return
    setErr(''); setMsg('')
    const usesOptions = !['fill_blank', 'numeric'].includes(q.question_type)
    const activeIds = q.question_type === 'true_false' ? ids.slice(0, 2) : usesOptions ? ids : []
    if (!q.topic_id || !q.body.trim() || (usesOptions && activeIds.some((_, n) => !q.opts[n].trim()))) return setErr(`Fill in the topic, question and all ${activeIds.length} options.`)
    if (!usesOptions && !q.correct.trim()) return setErr('Enter the correct answer.')
    if (q.question_type === 'numeric' && (!Number.isFinite(Number(q.correct)) || !Number.isFinite(Number(q.tolerance)) || Number(q.tolerance) < 0)) return setErr('Enter a valid numeric answer and a tolerance of zero or more.')
    if (q.question_type === 'multiple_select' && q.correct.split(',').filter(Boolean).length < 2) return setErr('Choose at least two correct options for a multiple-select question.')
    if (q.image_url && !q.image_alt.trim()) return setErr('Describe the picture so students using screen readers can follow.')
    setSaving(true)
    const options = activeIds.map((id, n) => ({ id, text: q.opts[n].trim() }))
    const pairType = ['matching', 'image_labeling'].includes(q.question_type)
    const correct = pairType ? ids.map((id, n) => id + '=' + (n + 1)).join(',') : ['multiple_select', 'ordering'].includes(q.question_type) ? q.correct.split(',').map((x) => x.trim()).filter(Boolean).join(',') : q.correct
    if (pairType && q.matches.some((x) => !x.trim())) { setSaving(false); return setErr('Fill in all four matching labels.') }
    if (q.question_type === 'image_labeling' && !q.image_url) { setSaving(false); return setErr('Add the diagram or picture students will label.') }
    if (q.question_type === 'ordering' && new Set(correct.split(',')).size !== activeIds.length) { setSaving(false); return setErr('The correct order must contain every option ID once.') }
    const content = { match_choices: pairType ? q.matches.map((text, n) => ({ id: String(n + 1), text: text.trim() })) : [], passage_text: q.passage_text.trim() || null, passage_group: q.passage_text.trim() ? (q.passage_group.trim() || null) : null }
    const pic = { image_url: q.image_url || null, image_alt: q.image_alt.trim() || null }
    let id = editing
    if (id) {
      const { error } = await supabase.from('questions').update({ topic_id: q.topic_id, question_type: q.question_type, body: q.body.trim(), options, ...content, ...pic }).eq('id', id)
      if (error) { setSaving(false); return setErr(error.message) }
    } else {
      const { data, error } = await supabase.from('questions')
        .insert({ topic_id: q.topic_id, question_type: q.question_type, body: q.body.trim(), options, ...content, ...pic, status: 'draft', created_by: uid }).select('id').single()
      if (error) { setSaving(false); return setErr(error.message) }
      id = data.id
    }
    const { error: e2 } = await supabase.from('question_answers')
      .upsert({ question_id: id, correct_id: correct, acceptable_answers: q.question_type === 'fill_blank' ? [...new Set([correct, ...q.accepted.split(/\r?\n|,/).map((x) => x.trim()).filter(Boolean)])] : [], numeric_tolerance: q.question_type === 'numeric' ? Number(q.tolerance) : 0, explanation: q.explanation.trim() || null })
    if (e2) { setSaving(false); return setErr(e2.message) }
    if (after === 'submit') {
      const { error } = await supabase.rpc('submit_for_review', { p_ids: [id] })
      if (error) { setSaving(false); return setErr(error.message) }
    }
    if (after === 'publish') {
      const { error } = await supabase.from('questions').update({ status: 'published', reviewed_by: uid, reviewed_at: new Date().toISOString(), review_note: null }).eq('id', id)
      if (error) { setSaving(false); return setErr(error.message) }
    }
    setSaving(false)
    setMsg(after === 'submit' ? 'Sent to the review queue.' : after === 'publish' ? 'Published.' : 'Saved as draft.')
    setQ({ ...blank, topic_id: q.topic_id, question_type: q.question_type }); setEditing(null); load(); onChange?.()
  }

  async function submit(ids2) {
    const { error } = await supabase.rpc('submit_for_review', { p_ids: ids2 })
    setErr(error?.message || ''); load(); onChange?.()
  }
  async function unpublish(x) {
    const note = window.prompt('What is wrong with this question? The writer will see this note.')
    if (!note) return
    const { error } = await supabase.rpc('unpublish_question', { p_id: x.id, p_note: note })
    setErr(error?.message || ''); load(); onChange?.()
  }

  async function archive(x) {
    if (!isAdmin || !window.confirm('Archive this question? It will disappear from quizzes but can be restored later.')) return
    setErr(''); setMsg('')
    const { error } = await supabase.rpc('archive_question', { p_id: x.id })
    if (error) return setErr(error.message)
    if (editing === x.id) { setEditing(null); setQ(blank) }
    setMsg('Question archived.'); load(); onChange?.()
  }
  async function restore(x) {
    const { error } = await supabase.rpc('restore_question', { p_id: x.id })
    if (error) setErr(error.message); else { setMsg('Question restored as a draft.');load();onChange?.() }
  }
  async function showHistory(x) {
    const { data, error } = await supabase.rpc('question_history', { p_id: x.id })
    if (error) setErr(error.message); else setHistory({ question: x, rows: data || [] })
  }
  const myDrafts = list.filter((x) => x.status === 'draft' && x.created_by === uid).map((x) => x.id)

  return (
    <>
      <div className="card grid gap-2">
        <h3 className="text-xl">{editing ? 'Edit question' : 'Add a question'}</h3>
        <select className="field" value={q.topic_id} onChange={(e) => setQ({ ...q, topic_id: e.target.value })}>
          <option value="">Topic</option>
          {topics.map((t) => <option key={t.id} value={t.id}>{t.subjects?.name}, {t.class_level}: {t.title}</option>)}
        </select>
        <select className="field" value={q.question_type} onChange={(e) => changeType(e.target.value)} aria-label="Question type">
          <option value="single">Single answer</option>
          <option value="true_false">True or false</option>
          <option value="multiple_select">Multiple select</option>
          <option value="fill_blank">Fill in the blank</option>
          <option value="numeric">Numeric answer</option>
          <option value="matching">Matching pairs</option>
          <option value="ordering">Ordering and sequencing</option>
          <option value="image_labeling">Image labelling</option>
        </select>
        <textarea className="field" rows={3} placeholder="Question" value={q.body} onChange={(e) => setQ({ ...q, body: e.target.value })} />
        <details className="passage-editor">
          <summary>Add a shared reading passage (optional)</summary>
          <textarea className="field" rows={5} placeholder="Passage shown above the question" value={q.passage_text} onChange={(e) => setQ({ ...q, passage_text: e.target.value })} />
          <input className="field" placeholder="Passage group code, e.g. COMPREHENSION-1" value={q.passage_group} onChange={(e) => setQ({ ...q, passage_group: e.target.value })} />
          <small>Use the same group code and passage text on questions that belong together.</small>
        </details>
        <small>Maths: write $x^2 + 3x$ inline or $$\frac&#123;a&#125;&#123;b&#125;$$ on its own line. Use \$ for a real dollar sign. Works in options and explanations too.</small>
        <div className="flex flex-wrap items-center gap-2">
          <label className="tab">{uploading ? 'Uploadingâ€¦' : q.image_url ? 'Replace picture' : 'Add a picture'}
            <input type="file" accept="image/*" onChange={pickImage} disabled={uploading} style={{ display: 'none' }} />
          </label>
          {q.image_url && <button type="button" className="tab" onClick={() => setQ({ ...q, image_url: '', image_alt: '' })}>Remove picture</button>}
          <button type="button" className="tab" onClick={() => setShowImages(!showImages)}>Image library ({images.length})</button>
        </div>
        {showImages && <div className="question-image-library">{images.map((image) => <button type="button" key={image.id} onClick={() => { setQ({ ...q, image_url: image.url, image_alt: image.alt_text || q.image_alt });setShowImages(false) }}><img src={image.url} alt={image.alt_text || image.file_name || 'Question image'} /><small>{image.file_name || 'Saved image'}</small></button>)}{!images.length && <p>Upload an image to start the reusable library.</p>}</div>}
        {q.image_url && <input className="field" placeholder="Describe the picture for screen readers" value={q.image_alt} onChange={(e) => setQ({ ...q, image_alt: e.target.value })} />}
        {['matching', 'image_labeling'].includes(q.question_type) ? <fieldset className="matching-editor"><legend>{q.question_type === 'image_labeling' ? 'Image markers and labels' : 'Matching pairs'}</legend>
          {ids.map((id, n) => <div className="matching-editor-row" key={id}>
            <input className="field" placeholder={`Prompt ${n + 1}`} value={q.opts[n]} onChange={(e) => setQ({ ...q, opts: q.opts.map((o, k) => k === n ? e.target.value : o) })} />
            <span>matches</span>
            <input className="field" placeholder={`Answer ${n + 1}`} value={q.matches[n]} onChange={(e) => setQ({ ...q, matches: q.matches.map((o, k) => k === n ? e.target.value : o) })} />
          </div>)}
        </fieldset> : !['fill_blank', 'numeric'].includes(q.question_type) && (q.question_type === 'true_false' ? ids.slice(0, 2) : ids).map((id, n) => (
          <input key={id} className="field" placeholder={`Option ${id.toUpperCase()}`} value={q.opts[n]}
            readOnly={q.question_type === 'true_false'}
            onChange={(e) => setQ({ ...q, opts: q.opts.map((o, k) => (k === n ? e.target.value : o)) })} />
        ))}
        {['matching', 'image_labeling'].includes(q.question_type) ? null : q.question_type === 'ordering' ? <label>Correct order (option IDs separated by commas)<input className="field" placeholder="a,c,b,d" value={q.correct} onChange={(e) => setQ({ ...q, correct: e.target.value.toLowerCase() })} /></label> : q.question_type === 'multiple_select' ? <fieldset className="card correct-options"><legend>Correct options (choose all that apply)</legend>
          {ids.map((id) => <label key={id}><input type="checkbox" checked={q.correct.split(',').includes(id)} onChange={() => toggleCorrect(id)} /> Option {id.toUpperCase()}</label>)}
        </fieldset> : ['fill_blank', 'numeric'].includes(q.question_type) ? <>
          <input className="field" type={q.question_type === 'numeric' ? 'number' : 'text'} step="any" placeholder="Correct answer" value={q.correct} onChange={(e) => setQ({ ...q, correct: e.target.value })} />
          {q.question_type === 'fill_blank' && <textarea className="field" rows={2} placeholder="Other accepted answers, separated by commas or new lines" value={q.accepted} onChange={(e) => setQ({ ...q, accepted: e.target.value })} />}
          {q.question_type === 'numeric' && <label>Accepted tolerance<input className="field" type="number" min="0" step="any" value={q.tolerance} onChange={(e) => setQ({ ...q, tolerance: e.target.value })} /></label>}
        </> : <select className="field" value={q.correct} onChange={(e) => setQ({ ...q, correct: e.target.value })} aria-label="Correct option">
          {(q.question_type === 'true_false' ? ids.slice(0, 2) : ids).map((id) => <option key={id} value={id}>Correct: {id.toUpperCase()}</option>)}
        </select>}
        <textarea className="field" rows={2} placeholder="Explanation shown after the quiz" value={q.explanation} onChange={(e) => setQ({ ...q, explanation: e.target.value })} />
        {(q.body || q.opts.some(Boolean)) && (
          <div className="card" style={{ background: '#f9f8ff', boxShadow: 'none' }}>
            <small>Preview</small>
            <div style={{ fontWeight: 800 }}><RichText text={q.body} /></div>
            <QImage q={q} />
            {q.opts.map((o, n) => o && <div key={n}>{ids[n].toUpperCase()}. <RichText text={o} /></div>)}
            {q.explanation && <div className="mt-1"><small><RichText text={q.explanation} /></small></div>}
          </div>
        )}
        {err && <p role="alert" style={{ color: 'var(--color-margin)' }}>{err}</p>}
        {msg && <p role="status">{msg}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" disabled={saving} onClick={() => save('submit')}>{saving ? 'Savingâ€¦' : 'Send for review'}</button>
          <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => save('draft')}>Save draft</button>
          {isAdmin && <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => save('publish')}>Publish now</button>}
          {editing && <button className="btn btn-ghost" onClick={() => { setEditing(null); setQ(blank) }}>Cancel</button>}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {['all', 'draft', 'pending', 'published', 'archived'].map((f) => (
          <button key={f} className={'tab ' + (filter === f ? 'on' : '')} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : STATUS[f]}</button>
        ))}
        {canReview && <button className={'tab ' + (mine ? 'on' : '')} onClick={() => setMine(!mine)}>Mine only</button>}
        {myDrafts.length > 0 && <button className="btn btn-ghost" onClick={() => submit(myDrafts)}>Send all {myDrafts.length} drafts for review</button>}
      </div>

      <div className="question-list-filters mt-3" aria-label="Question filters">
        <select className="field" value={typeFilter} onChange={(e)=>setTypeFilter(e.target.value)} aria-label="Question type filter"><option value="all">All question types</option><option value="single">Single answer</option><option value="true_false">True or false</option><option value="multiple_select">Multiple select</option><option value="fill_blank">Fill in the blank</option><option value="numeric">Numeric</option><option value="matching">Matching</option><option value="ordering">Ordering</option><option value="image_labeling">Image labelling</option></select>
        <select className="field" value={levelFilter} onChange={(e)=>setLevelFilter(e.target.value)} aria-label="Class filter"><option value="all">All classes</option>{['JSS1','JSS2','JSS3','SS1','SS2','SS3'].map((level)=><option key={level}>{level}</option>)}</select>
        <select className="field" value={subjectFilter} onChange={(e)=>setSubjectFilter(e.target.value)} aria-label="Subject filter"><option value="all">All subjects</option>{[...new Map(topics.map((t)=>[t.subject_id,t.subjects?.name])).entries()].sort((a,b)=>(a[1]||'').localeCompare(b[1]||'')).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
        <select className="field" value={categoryFilter} onChange={(e)=>setCategoryFilter(e.target.value)} aria-label="Category filter"><option value="all">All categories</option><option value="sciences">Sciences</option><option value="arts">Arts</option><option value="commercial">Commercial</option><option value="uncategorised">Uncategorised</option></select>
      </div>

      <div className="mt-3 grid gap-2">
        {loadingList && <p role="status">Loading questions…</p>}
        {!loadingList && list.length === 0 && <p>No questions match these filters.</p>}
        {list.map((x) => {
          const own = x.created_by === uid
          return (
            <div key={x.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <span>{x.body}<br /><small>{x.topics?.subjects?.name} · {x.topics?.class_level}, {x.topics?.title}{x.topics?.subjects?.category ? ` · ${x.topics.subjects.category}` : ' · all categories'}</small></span>
                <span className="chip">{STATUS[x.status]}</span>
              </div>
              {x.status === 'draft' && x.review_note && (
                <p className="mt-2" style={{ color: 'var(--color-margin)' }}><b>Sent back:</b> {x.review_note}</p>
              )}
              <p className="question-quality-meta">{x.performance_attempts > 0 ? <>{x.performance_accuracy}% correct from {x.performance_attempts} answers</> : 'Not enough learner data'}{x.performance_difficulty && <b>{x.performance_difficulty}</b>}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {x.status === 'draft' && (own || isAdmin) && <button className="tab" onClick={() => edit(x)}>Edit</button>}
                {x.status === 'draft' && (own || isAdmin) && <button className="tab" onClick={() => submit([x.id])}>Send for review</button>}
                {isAdmin && x.status !== 'draft' && <button className="tab" onClick={() => edit(x)}>Edit</button>}
                {x.status === 'published' && canReview && <button className="tab" onClick={() => unpublish(x)}>Unpublish</button>}
                {canReview && <button className="tab" onClick={() => showHistory(x)}>History</button>}
                {isAdmin && x.status !== 'archived' && <button className="tab danger" onClick={() => archive(x)}>Archive</button>}
                {isAdmin && x.status === 'archived' && <button className="tab" onClick={() => restore(x)}>Restore</button>}
              </div>
            </div>
          )
        })}
      </div>
      {total > 0 && <nav className="question-pagination" aria-label="Question pages"><span>Showing {(page-1)*PAGE_SIZE+1}–{Math.min(page*PAGE_SIZE,total)} of {total.toLocaleString()}</span><div><button className="tab" disabled={page===1||loadingList} onClick={()=>setPage((p)=>p-1)}>Previous</button><b>Page {page} of {Math.max(1,Math.ceil(total/PAGE_SIZE))}</b><button className="tab" disabled={page>=Math.ceil(total/PAGE_SIZE)||loadingList} onClick={()=>setPage((p)=>p+1)}>Next</button></div></nav>}
      {history && <div className="quality-history card mt-3"><div className="flex justify-between gap-2"><h3>Version history</h3><button className="tab" onClick={() => setHistory(null)}>Close</button></div><p>{history.question.body}</p>{history.rows.map((row) => <details key={row.version}><summary>Version {row.version} · {row.kind} · {new Date(row.changed_at).toLocaleString()}</summary><pre>{JSON.stringify(row.snapshot, null, 2)}</pre></details>)}</div>}
    </>
  )
}

