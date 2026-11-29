import { useEffect, useState } from 'react'
import { useAuth } from '../../auth'
import { supabase } from '../../lib/supabase'
import { uploadQuestionImage } from '../../lib/image'
import RichText from '../../components/RichText'
import QImage from '../../components/QImage'

const ids = ['a', 'b', 'c', 'd']
const blank = { topic_id: '', body: '', opts: ['', '', '', ''], correct: 'a', explanation: '', image_url: '', image_alt: '' }
const STATUS = { draft: 'Draft', pending: 'In review', published: 'Published' }

export default function Questions({ onChange, search = '' }) {
  const { session, profile } = useAuth()
  const uid = session.user.id
  const isAdmin = profile.role === 'admin'
  const canReview = isAdmin || profile.role === 'reviewer'
  const [topics, setTopics] = useState([])
  const [list, setList] = useState([])
  const [filter, setFilter] = useState('all')
  const [mine, setMine] = useState(!canReview)
  const [q, setQ] = useState(blank)
  const [editing, setEditing] = useState(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = () => {
    let r = supabase.from('questions').select('id,body,status,review_note,created_by,topics(title,class_level)')
      .order('created_at', { ascending: false }).limit(50)
    if (mine) r = r.eq('created_by', uid)
    if (filter !== 'all') r = r.eq('status', filter)
    if (search.trim()) r = r.ilike('body', `%${search.trim()}%`)
    r.then(({ data }) => setList(data || []))
  }
  useEffect(() => {
    supabase.from('topics').select('id,title,class_level,subjects(name)').order('title').then(({ data }) => setTopics(data || []))
  }, [])
  useEffect(load, [mine, filter, search])

  async function edit(x) {
    const [{ data: full }, { data: ans }] = await Promise.all([
      supabase.from('questions').select('topic_id,body,options,image_url,image_alt').eq('id', x.id).single(),
      supabase.from('question_answers').select('correct_id,explanation').eq('question_id', x.id).maybeSingle(),
    ])
    setEditing(x.id); setErr(''); setMsg('')
    setQ({ topic_id: full.topic_id, body: full.body, opts: ids.map((id) => full.options.find((o) => o.id === id)?.text || ''),
      correct: ans?.correct_id || 'a', explanation: ans?.explanation || '',
      image_url: full.image_url || '', image_alt: full.image_alt || '' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function pickImage(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setErr(''); setUploading(true)
    try { const url = await uploadQuestionImage(file, uid); setQ((p) => ({ ...p, image_url: url })) } catch (x) { setErr(x.message) }
    setUploading(false)
  }

  // after: 'draft' | 'submit' | 'publish' (publish is admin only)
  async function save(after) {
    if (saving) return
    setErr(''); setMsg('')
    if (!q.topic_id || !q.body.trim() || q.opts.some((o) => !o.trim())) return setErr('Fill in the topic, question and all four options.')
    if (q.image_url && !q.image_alt.trim()) return setErr('Describe the picture so students using screen readers can follow.')
    setSaving(true)
    const options = ids.map((id, n) => ({ id, text: q.opts[n].trim() }))
    const pic = { image_url: q.image_url || null, image_alt: q.image_alt.trim() || null }
    let id = editing
    if (id) {
      const { error } = await supabase.from('questions').update({ topic_id: q.topic_id, body: q.body.trim(), options, ...pic }).eq('id', id)
      if (error) { setSaving(false); return setErr(error.message) }
    } else {
      const { data, error } = await supabase.from('questions')
        .insert({ topic_id: q.topic_id, body: q.body.trim(), options, ...pic, status: 'draft', created_by: uid }).select('id').single()
      if (error) { setSaving(false); return setErr(error.message) }
      id = data.id
    }
    const { error: e2 } = await supabase.from('question_answers')
      .upsert({ question_id: id, correct_id: q.correct, explanation: q.explanation.trim() || null })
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
    setQ({ ...blank, topic_id: q.topic_id }); setEditing(null); load(); onChange?.()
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

  async function remove(x) {
    if (!isAdmin || !window.confirm('Delete this question permanently? Its answers and attempt history for this question will also be removed.')) return
    setErr(''); setMsg('')
    const { error } = await supabase.from('questions').delete().eq('id', x.id)
    if (error) { setSaving(false); return setErr(error.message) }
    if (editing === x.id) { setEditing(null); setQ(blank) }
    setMsg('Question deleted.'); load(); onChange?.()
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
        <textarea className="field" rows={3} placeholder="Question" value={q.body} onChange={(e) => setQ({ ...q, body: e.target.value })} />
        <small>Maths: write $x^2 + 3x$ inline or $$\frac&#123;a&#125;&#123;b&#125;$$ on its own line. Use \$ for a real dollar sign. Works in options and explanations too.</small>
        <div className="flex flex-wrap items-center gap-2">
          <label className="tab">{uploading ? 'Uploadingâ€¦' : q.image_url ? 'Replace picture' : 'Add a picture'}
            <input type="file" accept="image/*" onChange={pickImage} disabled={uploading} style={{ display: 'none' }} />
          </label>
          {q.image_url && <button type="button" className="tab" onClick={() => setQ({ ...q, image_url: '', image_alt: '' })}>Remove picture</button>}
        </div>
        {q.image_url && <input className="field" placeholder="Describe the picture for screen readers" value={q.image_alt} onChange={(e) => setQ({ ...q, image_alt: e.target.value })} />}
        {ids.map((id, n) => (
          <input key={id} className="field" placeholder={`Option ${id.toUpperCase()}`} value={q.opts[n]}
            onChange={(e) => setQ({ ...q, opts: q.opts.map((o, k) => (k === n ? e.target.value : o)) })} />
        ))}
        <select className="field" value={q.correct} onChange={(e) => setQ({ ...q, correct: e.target.value })} aria-label="Correct option">
          {ids.map((id) => <option key={id} value={id}>Correct: {id.toUpperCase()}</option>)}
        </select>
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
        {['all', 'draft', 'pending', 'published'].map((f) => (
          <button key={f} className={'tab ' + (filter === f ? 'on' : '')} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : STATUS[f]}</button>
        ))}
        {canReview && <button className={'tab ' + (mine ? 'on' : '')} onClick={() => setMine(!mine)}>Mine only</button>}
        {myDrafts.length > 0 && <button className="btn btn-ghost" onClick={() => submit(myDrafts)}>Send all {myDrafts.length} drafts for review</button>}
      </div>

      <div className="mt-3 grid gap-2">
        {list.length === 0 && <p>No questions here yet.</p>}
        {list.map((x) => {
          const own = x.created_by === uid
          return (
            <div key={x.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <span>{x.body}<br /><small>{x.topics?.class_level}, {x.topics?.title}</small></span>
                <span className="chip">{STATUS[x.status]}</span>
              </div>
              {x.status === 'draft' && x.review_note && (
                <p className="mt-2" style={{ color: 'var(--color-margin)' }}><b>Sent back:</b> {x.review_note}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {x.status === 'draft' && (own || isAdmin) && <button className="tab" onClick={() => edit(x)}>Edit</button>}
                {x.status === 'draft' && (own || isAdmin) && <button className="tab" onClick={() => submit([x.id])}>Send for review</button>}
                {isAdmin && x.status !== 'draft' && <button className="tab" onClick={() => edit(x)}>Edit</button>}
                {x.status === 'published' && canReview && <button className="tab" onClick={() => unpublish(x)}>Unpublish</button>}
                {isAdmin && <button className="tab danger" onClick={() => remove(x)}>Delete</button>}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

