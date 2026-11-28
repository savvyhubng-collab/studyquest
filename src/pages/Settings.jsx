import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import { AVATARS, CLASS_LEVELS } from '../lib/constants'
import Avatar from '../components/Avatar'
import { usernameOf } from '../lib/login'

export default function Settings() {
  const { profile, session, refresh } = useAuth()
  const [schools, setSchools] = useState([])
  const [f, setF] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.from('schools').select('id,name,state').eq('active', true).order('name').then(({ data }) => setSchools(data || []))
  }, [])
  useEffect(() => {
    if (profile) setF({ display_name: profile.display_name, school_id: profile.school_id || '', class_level: profile.class_level, avatar: profile.avatar || 'a1' })
  }, [profile])

  if (!f) return <p>Loading…</p>
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg('')
    const { error } = await supabase.rpc('update_my_profile', {
      p_display_name: f.display_name, p_school_id: f.school_id, p_class_level: f.class_level, p_avatar: f.avatar,
    })
    setMsg(error ? error.message : 'Saved.')
    if (!error) refresh()
    setBusy(false)
  }

  // Keep the student's current school selectable even if the admin has since hidden it
  const options = schools.some((s) => s.id === profile.school_id) || !profile.school_id
    ? schools : [{ id: profile.school_id, name: profile.schools?.name || 'Your school' }, ...schools]

  return (
    <>
      <h1 className="text-3xl">Settings</h1>
      <form onSubmit={save} className="card mt-4 grid gap-3">
        <b>Choose your avatar</b>
        <div className="avatar-pick">
          {AVATARS.map((id) => (
            <button type="button" key={id} className={f.avatar === id ? 'on' : ''} onClick={() => setF({ ...f, avatar: id })} aria-label={`Avatar ${id}`} aria-pressed={f.avatar === id}>
              <Avatar id={id} name={f.display_name} size={52} />
            </button>
          ))}
        </div>
        <label><b>Nickname</b>
          <input className="field" value={f.display_name} maxLength={20} required onChange={set('display_name')} />
        </label>
        <small>Everyone can see your nickname on the leaderboard. Don't use your full name.</small>
        <label><b>School</b>
          <select className="field" required value={f.school_id} onChange={set('school_id')}>
            <option value="">Choose your school</option>
            {options.map((s) => <option key={s.id} value={s.id}>{s.name}{s.state ? `, ${s.state}` : ''}</option>)}
          </select>
        </label>
        <label><b>Class</b>
          <select className="field" value={f.class_level} onChange={set('class_level')}>
            {CLASS_LEVELS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        {msg && <p role="status">{msg}</p>}
        <button className="btn" disabled={busy || !navigator.onLine}>Save changes</button>
      </form>
      <div className="card mt-4">
        <small>Your login</small>
        <div style={{ fontWeight: 800 }}>{usernameOf(session.user.email) || session.user.email}</div>
        {usernameOf(session.user.email) && <small>Forgot your password? Ask your teacher or an admin to reset it.</small>}
      </div>
      <div className="mt-4 grid gap-2">
        {['contributor', 'reviewer', 'admin'].includes(profile?.role) && <Link to="/admin" className="btn btn-ghost no-underline">Question bank</Link>}
        <button className="btn btn-ghost" onClick={() => supabase.auth.signOut()}>Log out</button>
      </div>
    </>
  )
}
