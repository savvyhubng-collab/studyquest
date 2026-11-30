import { Volume2, VolumeX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { speakQuestion, speechAvailable, stopSpeaking } from '../lib/speech'

export default function ReadAloudButton({ question, auto = false }) {
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => {
    setSpeaking(false)
    if (auto && speechAvailable()) { speakQuestion(question); setSpeaking(true) }
    return stopSpeaking
  }, [question?.id, auto])
  if (!speechAvailable()) return null
  return <button type="button" className="read-aloud-button" aria-pressed={speaking} onClick={() => { if (speaking) { stopSpeaking(); setSpeaking(false) } else { speakQuestion(question); setSpeaking(true) } }}>
    {speaking ? <VolumeX size={19} /> : <Volume2 size={19} />}<span>{speaking ? 'Stop reading' : 'Read aloud'}</span>
  </button>
}
