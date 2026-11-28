import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { toLoginEmail } from '../../lib/login'

const ROLES = [['contributor', 'Contributor (writes questions)'], ['reviewer', 'Reviewer (approves questions)'], ['admin', 'Admin (everything)'], ['student', 'Student (remove staff access)']]

export default function Team() {
  const [rows, setRows] = useState([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('contributor')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [rp, setRp] = useState({ login: '', password: '' })
  const [rpMsg, setRpMsg] = useState('')

  const load = () => supabase.rpc('admin_list_staff').then(({ data }) => setRows(data || []))
  useEffect(() => { load() }, [])

  async function save(e) {
    e.preventDefault(); setErr(''); setMsg('')
    const { error } = await supabase.rpc('admin_set_role', { p_email: email, p_role: role })
    if (error) return setErr(error.message)
    setMsg('Role updated.'); setEmail(''); load()
  }

  async function reset(e) {
    e.preventDefault(); setRpMsg('')
    const { error } = await supabase.rpc('admin_reset_password', { p_email: toLoginEmail(rp.login), p_password: rp.password })
    setRpMsg(error ? error.message : 'Password changed. Tell the student their new password.')
    if (!error) setRp({ login: '', password: '' })
  }

  return (
    <>
      <form onSubmit={save} className="card grid gap-2">
        <h3 className="text-xl">Give someone a role</h3>
        <p><small>They must have signed up in the app first.</small></p>
        <input className="field" type="email" required placeholder="Their account email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <select className="field" value={role} onChange={(e) => setRole(e.target.value)}>
          {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {err && <p role="alert" style={{ color: 'var(--color-margin)' }}>{err}</p>}
        {msg && <p role="status">{msg}</p>}
        <button className="btn">Save role</button>
      </form>
      <form onSubmit={reset} className="card mt-4 grid gap-2">
        <h3 className="text-xl">Reset a student's password</h3>
        <p><small>For students who signed up with a username and forgot their password.</small></p>
        <input className="field" required placeholder="Their username or email" autoCapitalize="none" value={rp.login} onChange={(e) => setRp({ ...rp, login: e.target.value })} />
        <input className="field" required minLength={6} placeholder="New password (6+ characters)" value={rp.password} onChange={(e) => setRp({ ...rp, password: e.target.value })} />
        {rpMsg && <p role="status">{rpMsg}</p>}
        <button className="btn">Reset password</button>
      </form>
      <div className="mt-4 grid gap-2">
        {rows.map((r) => (
          <div key={r.id} className="card flex items-center justify-between gap-2">
            <span><b>{r.display_name}</b><br /><small>{r.email}</small></span>
            <span className="chip">{r.role}</span>
          </div>
        ))}
      </div>
    </>
  )
}
