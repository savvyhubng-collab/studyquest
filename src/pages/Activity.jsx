import { useEffect, useState } from 'react'
import { BarChart3, CheckCircle2, Star, Timer } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { cacheSet } from '../lib/offline'
import { ago } from '../lib/time'
import CountUp from '../components/CountUp'

const icons = { quiz: [CheckCircle2, '#0b9652'], mock: [Timer, '#5a2efc'], badge: [Star, '#ffc233'], level: [BarChart3, '#5a2efc'] }

export default function Activity() {
  const [rows, setRows] = useState(null)
  useEffect(() => {
    supabase.from('activity_log').select('kind,title,xp,created_at').order('created_at', { ascending: false }).limit(50)
      .then(({ data }) => { setRows(data || []); if (data?.[0]) cacheSet('seen', data[0].created_at) })
  }, [])
  return (
    <>
      <h1 className="text-3xl">Activity</h1>
      <div className="card mt-4">
        {rows && rows.length === 0 && <p>Nothing yet. Finish a quiz to get started.</p>}
        {(rows || []).map((a, n) => {
          const [Icon, color] = icons[a.kind] || icons.quiz
          return (
            <div key={n} className="row">
              <Icon size={26} color={color} fill={a.kind === 'badge' ? color : 'none'} />
              <div className="grow"><div style={{ fontWeight: 700 }}>{a.title}</div><small>{ago(a.created_at)}</small></div>
              {a.xp > 0 && <span className="xp-plus"><CountUp value={a.xp} prefix="+" suffix=" XP" /></span>}
            </div>
          )
        })}
      </div>
    </>
  )
}
