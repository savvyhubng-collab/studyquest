import { imgSave } from './imgcache'
// Offline helpers: local cache, pending-attempt queue, and sync.
const P = 'sq:'
export const cacheGet = (k) => { try { return JSON.parse(localStorage.getItem(P + k)) } catch { return null } }
export const cacheSet = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)) } catch { /* storage full */ } }

export const isNetworkError = (error) =>
  !!error && (!navigator.onLine || /fetch|network|load failed|offline/i.test(error.message || ''))

// Download up to 30 questions (no answers) for a topic so it works offline.
export async function savePool(supabase, topicId) {
  const [{ data, error }, topic] = await Promise.all([
    supabase.rpc('get_quiz', { p_topic: topicId, p_count: 30 }),
    supabase.from('topics').select('*, subjects(name)').eq('id', topicId).maybeSingle(),
  ])
  if (topic.data) cacheSet('topic:' + topicId, topic.data)
  if (error || !data) return false
  cacheSet('pool:' + topicId, data)
  await Promise.all(data.filter((q) => q.image_url).map((q) => imgSave(q.image_url)))
  return true
}

// Answers are scored on the server, so offline attempts wait in a queue.
const queueAll = () => cacheGet('queue') || []
export function queueAdd(item) {
  cacheSet('queue', [...queueAll(), { id: crypto.randomUUID(), at: Date.now(), ...item }])
}

export async function flushQueue(supabase, userId) {
  let q = queueAll()
  const done = []
  for (const item of q.filter((i) => i.user_id === userId)) {
    const { data, error } = await supabase.rpc('submit_attempt', { p_topic: item.topic_id, p_answers: item.answers })
    if (error && isNetworkError(error)) break
    q = q.filter((i) => i.id !== item.id) // drop on success or server rejection so bad items never loop
    if (!error) done.push(data)
  }
  cacheSet('queue', q)
  return done
}

