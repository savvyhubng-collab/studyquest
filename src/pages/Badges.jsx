import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { cacheGet, cacheSet } from '../lib/offline'
import CountUp from '../components/CountUp'

export default function Badges() {
  const [list, setList] = useState(() => cacheGet('badges') || [])

  useEffect(() => {
    if (!navigator.onLine) return
    supabase.rpc('my_badges').then(({ data, error }) => { if (!error && data) { setList(data); cacheSet('badges', data) } })
  }, [])

  const sorted = [...list].sort((a, b) => (b.earned_at ? 1 : 0) - (a.earned_at ? 1 : 0))
  const earned = list.filter((b) => b.earned_at).length

  return (
    <>
      <h1 className="text-3xl">Badges</h1>
      <p className="mt-1">{earned} of {list.length} earned</p>
      <div className="badge-grid mt-4">
        {sorted.map((b) => (
          <div key={b.id} className={'card bcard ' + (b.earned_at ? '' : 'locked')}>
            <div className="ico" aria-hidden="true">{b.icon}</div>
            <b className="display" style={{ display: 'block', marginTop: '.4rem' }}>{b.name}</b>
            <small style={{ display: 'block', minHeight: '2.4em' }}>{b.description}</small>
            {b.earned_at
              ? <span className="chip mt-2"><CountUp value={b.xp} prefix="+" suffix=" XP earned" /></span>
              : b.progress != null
                ? <>
                    <div className="bar mt-2" aria-label="Progress"><i style={{ width: `${(b.progress / b.target) * 100}%` }} /></div>
                    <small>{b.progress} / {b.target}</small>
                  </>
                : <small>Locked</small>}
          </div>
        ))}
      </div>
    </>
  )
}
