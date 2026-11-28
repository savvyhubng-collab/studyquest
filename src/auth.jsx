import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { cacheGet, cacheSet, flushQueue } from './lib/offline'

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)

// Flat levels: 1,000 XP each (Level 1 = 0 to 999 XP)
export const XP_PER_LEVEL = 1000
export const levelFor = (xp = 0) => Math.floor(xp / XP_PER_LEVEL) + 1
export const levelStart = (lvl) => (lvl - 1) * XP_PER_LEVEL
export const LEVEL_TITLES = ['Newcomer', 'Explorer', 'Rising Scholar', 'Sharp Mind', 'Achiever', 'Trailblazer', 'Prefect', 'Champion', 'Valedictorian', 'Professor']
export const titleFor = (lvl) => LEVEL_TITLES[Math.min(lvl, LEVEL_TITLES.length) - 1]

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(null)
  const [stats, setStats] = useState(null)
  const [synced, setSynced] = useState([])

  const load = useCallback(async (uid) => {
    if (!uid) { setProfile(null); setStats(null); return }
    const [p, s] = await Promise.all([
      supabase.from('profiles').select('*, schools(name)').eq('id', uid).single(),
      supabase.from('user_stats').select('*').eq('user_id', uid).maybeSingle(),
    ])
    // Fall back to the saved copy when offline (only if it belongs to this user)
    if (p.data) cacheSet('profile', p.data)
    if (s.data) cacheSet('stats', s.data)
    const cp = cacheGet('profile'), cs = cacheGet('stats')
    setProfile(p.data ?? (cp?.id === uid ? cp : null))
    setStats(s.data ?? (cs?.user_id === uid ? cs : null))
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); load(data.session?.user.id) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); load(s?.user.id) })
    return () => sub.subscription.unsubscribe()
  }, [load])

  // Score quizzes taken offline as soon as we are back online
  const uid = session?.user?.id
  useEffect(() => {
    if (!uid) return
    const sync = async () => {
      if (!navigator.onLine) return
      const done = await flushQueue(supabase, uid)
      if (done.length) { setSynced(done); load(uid) }
    }
    sync()
    window.addEventListener('online', sync)
    return () => window.removeEventListener('online', sync)
  }, [uid, load])

  return (
    <Ctx.Provider value={{ session, profile, stats, synced, dismissSynced: () => setSynced([]), refresh: () => load(uid) }}>
      {children}
    </Ctx.Provider>
  )
}
