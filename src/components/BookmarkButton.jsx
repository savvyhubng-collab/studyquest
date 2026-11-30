import { useEffect, useState } from 'react'
import { Bookmark } from 'lucide-react'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'

export default function BookmarkButton({ questionId, compact = false }) {
  const { session } = useAuth()
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!questionId || !session?.user?.id || !navigator.onLine) return
    supabase.from('question_bookmarks').select('question_id').eq('user_id', session.user.id).eq('question_id', questionId).maybeSingle()
      .then(({ data }) => setSaved(Boolean(data)))
  }, [questionId, session?.user?.id])

  async function toggle() {
    if (busy || !navigator.onLine) return
    setBusy(true)
    const result = saved
      ? await supabase.from('question_bookmarks').delete().eq('user_id', session.user.id).eq('question_id', questionId)
      : await supabase.from('question_bookmarks').insert({ user_id: session.user.id, question_id: questionId })
    if (!result.error) setSaved(!saved)
    setBusy(false)
  }

  return <button type="button" className={`bookmark-button${saved ? ' saved' : ''}${compact ? ' compact' : ''}`} onClick={toggle} disabled={busy || !navigator.onLine} aria-pressed={saved} title={navigator.onLine ? (saved ? 'Remove bookmark' : 'Save this question') : 'Bookmarks need an internet connection'}>
    <Bookmark size={19} fill={saved ? 'currentColor' : 'none'} /><span>{saved ? 'Saved' : 'Save question'}</span>
  </button>
}