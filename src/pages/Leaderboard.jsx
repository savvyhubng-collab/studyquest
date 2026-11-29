import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { levelFor } from '../auth'
import Avatar from '../components/Avatar'
import CountUp from '../components/CountUp'

export default function Leaderboard() {
  const [tab, setTab] = useState('students')
  const [rows, setRows] = useState([])

  useEffect(() => {
    const view = tab === 'students' ? 'leaderboard_students' : 'leaderboard_schools'
    supabase.from(view).select('*').limit(50).then(({ data }) => setRows(data || []))
  }, [tab])

  return (
    <>
      <h1 className="text-3xl">Leaderboard</h1>
      <div className="mt-3 flex gap-2">
        <button className={'tab ' + (tab === 'students' ? 'on' : '')} onClick={() => setTab('students')}>Students</button>
        <button className={'tab ' + (tab === 'schools' ? 'on' : '')} onClick={() => setTab('schools')}>Schools</button>
      </div>
      {rows.length === 0 && <p className="mt-4">Nobody is on the board yet. Finish a quiz to be first.</p>}
      <div className="card mt-4">
        {rows.map((r, n) => (
          <div key={n} className="row">
            <span className={'pos ' + (n < 3 ? 'p' + (n + 1) : '')}>{n + 1}</span>
            {tab === 'students' && <Avatar id={r.avatar} name={r.display_name} size={38} />}
            <div className="grow">
              <b>{tab === 'students' ? r.display_name : r.school}</b><br />
              <small>{tab === 'students' ? r.school : `${r.students} students${r.state ? `, ${r.state}` : ''}`}</small>
            </div>
            <span className="pts"><CountUp value={r.total_xp} suffix=" pts" />{tab === 'students' ? ` · Lv ${levelFor(r.total_xp)}` : ''}</span>
          </div>
        ))}
      </div>
    </>
  )
}
