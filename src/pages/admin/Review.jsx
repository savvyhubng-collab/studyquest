import { useEffect, useState } from 'react'
import { useAuth } from '../../auth'
import { supabase } from '../../lib/supabase'
import RichText from '../../components/RichText'
import QImage from '../../components/QImage'

export default function Review({ onChange }) {
  const { profile } = useAuth()
  const [items, setItems] = useState(null)
  const [note, setNote] = useState({})
  const [open, setOpen] = useState(null)
  const [err, setErr] = useState('')

  const load = () => supabase.rpc('review_queue').then(({ data, error }) => { if (error) setErr(error.message); else setItems(data) })
  useEffect(() => { load() }, [])

  async function act(id, action) {
    setErr('')
    const { error } = await supabase.rpc('review_question', { p_id: id, p_action: action, p_note: note[id] || null })
    if (error) return setErr(error.message)
    setOpen(null); load(); onChange?.()
  }

  if (!items) return <p>{err || 'Loading the queue…'}</p>
  return (
    <>
      <p>{items.length} question{items.length === 1 ? '' : 's'} waiting.</p>
      {err && <p role="alert" style={{ color: 'var(--color-margin)' }}>{err}</p>}
      <div className="mt-3 grid gap-3">
        {items.map((x) => {
          const blocked = x.is_mine && profile.role !== 'admin'
          return (
            <div key={x.id} className="card">
              <small>{x.subject}, {x.class_level}: {x.topic}. Written by {x.creator}{x.is_mine ? ' (you)' : ''}</small>
              <h3 className="mt-1 text-xl"><RichText text={x.body} /></h3>
              <QImage q={x} />
              {x.options.map((o) => (
                <div key={o.id} className={'opt ' + (o.id === x.correct_id ? 'right' : '')}>{o.id.toUpperCase()}. <RichText text={o.text} /></div>
              ))}
              {x.explanation && <p className="mt-2"><b>Explanation:</b> <RichText text={x.explanation} /></p>}
              {x.previous_note && <p className="mt-2"><small>Earlier note: {x.previous_note}</small></p>}
              {blocked ? <p className="mt-2">Waiting for another reviewer.</p> : open === x.id ? (
                <div className="mt-3 grid gap-2">
                  <textarea className="field" rows={2} placeholder="What needs fixing?" value={note[x.id] || ''} onChange={(e) => setNote({ ...note, [x.id]: e.target.value })} />
                  <div className="flex gap-2">
                    <button className="btn" onClick={() => act(x.id, 'return')}>Send back</button>
                    <button className="btn btn-ghost" onClick={() => setOpen(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex gap-2">
                  <button className="btn" onClick={() => act(x.id, 'approve')}>Approve and publish</button>
                  <button className="btn btn-ghost" onClick={() => setOpen(x.id)}>Send back</button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
