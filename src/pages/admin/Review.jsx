import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth'
import { supabase } from '../../lib/supabase'
import RichText from '../../components/RichText'
import QImage from '../../components/QImage'

export default function Review({ onChange }) {
  const { profile } = useAuth()
  const [items, setItems] = useState(null)
  const [note, setNote] = useState('')
  const [open, setOpen] = useState(null)
  const [err, setErr] = useState('')
  const [message, setMessage] = useState('')
  const [selected, setSelected] = useState([])
  const [bulkBusy, setBulkBusy] = useState(false)

  async function load() {
    setErr('')
    const { data, error } = await supabase.rpc('review_queue')
    if (error) {
      setErr(error.message)
      setItems([])
      return
    }

    const nextItems = data || []
    setItems(nextItems)
    setSelected((current) => current.filter((id) => nextItems.some((item) => item.id === id)))
  }

  useEffect(() => { load() }, [])

  const eligibleItems = useMemo(
    () => (items || []).filter((item) => !(item.is_mine && profile?.role !== 'admin')),
    [items, profile?.role],
  )
  const eligibleIds = eligibleItems.map((item) => item.id)
  const allEligibleSelected = eligibleIds.length > 0 && eligibleIds.every((id) => selected.includes(id))

  function toggleSelected(id) {
    setSelected((current) => (
      current.includes(id) ? current.filter((itemId) => itemId !== id) : [...current, id]
    ))
  }

  function toggleAllEligible() {
    setSelected(allEligibleSelected ? [] : eligibleIds)
  }

  async function act(id, action) {
    setErr('')
    setMessage('')
    const { error } = await supabase.rpc('review_question', {
      p_id: id,
      p_action: action,
      p_note: note || null,
    })
    if (error) return setErr(error.message)
    setSelected((current) => current.filter((itemId) => itemId !== id))
    setNote('')
    setOpen(null)
    await load()
    onChange?.()
  }

  async function approveSelected() {
    const ids = selected.filter((id) => eligibleIds.includes(id))
    if (!ids.length || bulkBusy) return
    if (!window.confirm(`Approve and publish ${ids.length} selected question${ids.length === 1 ? '' : 's'}?`)) return

    setBulkBusy(true)
    setErr('')
    setMessage('')

    let approved = 0
    const failures = []
    for (const id of ids) {
      const { error } = await supabase.rpc('review_question', {
        p_id: id,
        p_action: 'approve',
        p_note: null,
      })
      if (error) failures.push(error.message)
      else approved += 1
    }

    setSelected([])
    setBulkBusy(false)
    setMessage(`${approved} question${approved === 1 ? '' : 's'} approved and published.`)
    if (failures.length) setErr(`${failures.length} question${failures.length === 1 ? '' : 's'} could not be approved. ${[...new Set(failures)].join(' ')}`)
    await load()
    onChange?.()
  }

  if (items === null) return <div className="card muted">Loading review queue…</div>

  return <div>
    <h2>Review queue</h2>
    <p className="muted">Every question needs an independent check before learners see it. Contributors cannot approve their own work.</p>

    {items.length > 0 && <div className="review-bulk-bar">
      <label className="review-select-all">
        <input
          type="checkbox"
          checked={allEligibleSelected}
          onChange={toggleAllEligible}
          disabled={!eligibleIds.length || bulkBusy}
        />
        Select all eligible
      </label>
      <span className="muted">{selected.length} selected</span>
      <button className="btn primary" onClick={approveSelected} disabled={!selected.length || bulkBusy}>
        {bulkBusy ? 'Approving…' : 'Approve selected'}
      </button>
    </div>}

    {err && <div className="error">{err}</div>}
    {message && <div className="success">{message}</div>}
    {items.length === 0 && <div className="card muted">Nothing waiting for review.</div>}

    <div className="stack">
      {items.map((x) => {
        const blocked = x.is_mine && profile?.role !== 'admin'
        const isSelected = selected.includes(x.id)
        return <div className={`card review-card${isSelected ? ' selected' : ''}`} key={x.id}>
          <div className="review-card-head">
            {!blocked && <label className="review-select-question">
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleSelected(x.id)}
                disabled={bulkBusy}
              />
              Select
            </label>}
            <small className="muted">{x.subject}, {x.class_level}: {x.topic}. Written by {x.creator}{x.is_mine ? ' (you)' : ''}</small>
          </div>
          <h3 className="mt-1 text-xl"><RichText text={x.body} /></h3>
          <QImage q={x} />
          {['matching', 'image_labeling'].includes(x.question_type) ? <div className="option-preview">{(x.options || []).map((o, n) => <div className="opt right" key={o.id}><b>{o.text}</b> → {x.match_choices?.[n]?.text}</div>)}</div> : x.question_type === 'ordering' ? <div className="option-preview">{(x.correct_id || '').split(',').map((id, n) => { const option = (x.options || []).find((o) => o.id === id); return <div className="opt right" key={id}><b>{n + 1}.</b> {option?.text || id}</div> })}</div> : ['fill_blank', 'numeric'].includes(x.question_type) ? <div className="option-preview">
            <div className="opt right"><b>Correct answer:</b> {x.correct_id}</div>
            {x.question_type === 'fill_blank' && (x.acceptable_answers || []).length > 1 && <div className="opt"><b>Accepted variants:</b> {x.acceptable_answers.join(', ')}</div>}
            {x.question_type === 'numeric' && <div className="opt"><b>Tolerance:</b> ±{x.numeric_tolerance || 0}</div>}
          </div> : <div className="option-preview">
            {(x.options || []).map((o) => <div key={o.id} className={'opt ' + ((x.correct_id || '').split(',').includes(o.id) ? 'right' : '')}>
              <b>{o.id.toUpperCase()}.</b> <RichText text={o.text} />
            </div>)}
          </div>}
          {x.explanation && <p className="muted"><b>Explanation:</b> <RichText text={x.explanation} /></p>}
          {x.previous_note && <p className="mt-2"><small>Earlier note: {x.previous_note}</small></p>}
          {blocked
            ? <div className="review-blocked">Another reviewer must approve your question.</div>
            : <div className="review-actions">
              <button className="btn primary" onClick={() => act(x.id, 'approve')} disabled={bulkBusy}>Approve and publish</button>
              <button className="btn" onClick={() => setOpen(open === x.id ? null : x.id)} disabled={bulkBusy}>Send back</button>
            </div>}
          {open === x.id && <div className="return-box">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs fixing?" />
            <button className="btn danger" onClick={() => act(x.id, 'return')} disabled={!note.trim()}>Return to contributor</button>
          </div>}
        </div>
      })}
    </div>
  </div>
}

