export function speechAvailable() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
}

export function stopSpeaking() {
  if (speechAvailable()) window.speechSynthesis.cancel()
}

export function speakQuestion(question) {
  if (!speechAvailable() || !question) return false
  stopSpeaking()
  const parts = [question.passage_text, question.body]
  if (question.question_type === 'fill_blank' || question.question_type === 'numeric') parts.push('Type your answer.')
  else if (question.question_type === 'ordering') parts.push('Put these in order.', ...(question.options || []).map((o) => o.text))
  else if (['matching', 'image_labeling'].includes(question.question_type)) parts.push('Match each prompt with its correct label.', ...(question.options || []).map((o) => o.text))
  else parts.push(...(question.options || []).map((o, index) => `Option ${index + 1}. ${o.text}`))
  const utterance = new window.SpeechSynthesisUtterance(parts.filter(Boolean).join('. '))
  utterance.lang = 'en-NG'
  utterance.rate = 0.92
  window.speechSynthesis.speak(utterance)
  return true
}
