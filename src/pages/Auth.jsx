import { useEffect, useState } from 'react'
import { GraduationCap } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { AVATARS, CLASS_LEVELS } from '../lib/constants'
import Avatar from '../components/Avatar'
import { isUsername, toLoginEmail } from '../lib/login'

export default function Auth() {
  const [mode, setMode] = useState('login')
  const [byUsername, setByUsername] = useState(true)
  const [schools, setSchools] = useState([])
  const [f, setF] = useState({ login: '', username: '', email: '', password: '', display_name: '', school_id: '', class_level: 'SS1', class_category: 'sciences', avatar: 'a1' })
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.from('schools').select('id,name,state').eq('active', true).order('name')
      .then(({ data }) => setSchools(data || []))
  }, [])

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function submit(e) {
    e.preventDefault()
    setErr(''); setNote('')
    if (mode === 'signup' && byUsername && !isUsername(f.username)) {
      return setErr('Username: 3 to 20 characters, using letters, numbers, dots or underscores.')
    }
    setBusy(true)
    const email = mode === 'login' ? toLoginEmail(f.login) : byUsername ? toLoginEmail(f.username) : f.email.trim()
    const { error } = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email, password: f.password })
      : await supabase.auth.signUp({
          email, password: f.password,
          options: { data: { display_name: f.display_name, school_id: f.school_id, class_level: f.class_level, class_category: f.class_level.startsWith('SS') ? f.class_category : null, avatar: f.avatar } },
        })
    if (error) setErr(/already registered/i.test(error.message) && byUsername ? 'That username is taken. Try another.' : error.message)
    else if (mode === 'signup' && !byUsername) setNote('Account created. If you get a confirmation email, open it, then log in.')
    setBusy(false)
  }

  return (
    <form onSubmit={submit} className="mx-auto mt-10 grid max-w-sm gap-3">
      <div className="logo"><GraduationCap size={44} color="#3310a5" strokeWidth={2.2} /><span><b>Study<span>Quest</span></b><small>Learn. Practise. Excel.</small></span></div>
      <p>Practise your school subjects, earn XP, and climb the leaderboard.</p>

      {mode === 'login' && (
        <input className="field" placeholder="Username or email" autoCapitalize="none" autoCorrect="off" required value={f.login} onChange={set('login')} />
      )}
      {mode === 'signup' && byUsername && (
        <>
          <input className="field" placeholder="Choose a username" autoCapitalize="none" autoCorrect="off" required value={f.username} onChange={set('username')} />
          <small>Only you use this to log in. It is not shown to others.</small>
        </>
      )}
      {mode === 'signup' && !byUsername && (
        <input className="field" type="email" placeholder="Email" required value={f.email} onChange={set('email')} />
      )}
      <input className="field" type="password" placeholder="Password (6+ characters)" minLength={6} required value={f.password} onChange={set('password')} />
      {mode === 'signup' && byUsername && <small>Write your password somewhere safe. There is no email to reset it, so your teacher or an admin would have to.</small>}

      {mode === 'signup' && (
        <>
          <input className="field" placeholder="Nickname for the leaderboard" maxLength={20} required value={f.display_name} onChange={set('display_name')} />
          <small>Use a nickname, not your full name. Everyone can see it.</small>
          <select className="field" required value={f.school_id} onChange={set('school_id')}>
            <option value="">Choose your school</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name}{s.state ? `, ${s.state}` : ''}</option>)}
          </select>
          <select className="field" value={f.class_level} onChange={set('class_level')}>
            {CLASS_LEVELS.map((c) => <option key={c}>{c}</option>)}
          </select>
          {f.class_level.startsWith('SS') && <label><b>Class category</b><select className="field" value={f.class_category} onChange={set('class_category')}><option value="sciences">Sciences</option><option value="arts">Arts</option><option value="commercial">Commercial</option></select></label>}
          <fieldset className="avatar-picker">
            <legend>Choose your avatar</legend>
            <div className="avatar-options">
              {AVATARS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={f.avatar === id ? 'avatar-option selected' : 'avatar-option'}
                  aria-label={`Choose avatar ${id.slice(1)}`}
                  aria-pressed={f.avatar === id}
                  onClick={() => setF({ ...f, avatar: id })}
                >
                  <Avatar id={id} size={58} />
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}
      {err && <p role="alert" style={{ color: 'var(--color-margin)' }}>{err}</p>}
      {note && <p>{note}</p>}
      <button className="btn" disabled={busy}>{mode === 'login' ? 'Log in' : 'Create account'}</button>
      {mode === 'signup' && (
        <button type="button" className="tab" onClick={() => setByUsername(!byUsername)}>
          {byUsername ? 'I have an email, use it instead' : 'I do not have an email, use a username'}
        </button>
      )}
      <button type="button" className="btn btn-ghost" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setErr('') }}>
        {mode === 'login' ? 'New here? Create an account' : 'I already have an account'}
      </button>
    </form>
  )
}
