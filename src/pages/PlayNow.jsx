import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { cacheGet, cacheSet } from '../lib/offline'

// Centre "Play" button: jump straight into the suggested topic.
export default function PlayNow() {
  const [to, setTo] = useState(null)
  useEffect(() => {
    (async () => {
      let d = null
      if (navigator.onLine) {
        const r = await supabase.rpc('my_dashboard')
        if (!r.error && r.data) { d = r.data; cacheSet('dash', d) }
      }
      d = d ?? cacheGet('dash')
      setTo(d?.next_topic ? `/quiz/${d.next_topic.id}` : '/practice')
    })()
  }, [])
  return to ? <Navigate to={to} replace /> : <p>Finding your next topic…</p>
}
