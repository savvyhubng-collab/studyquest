import { useEffect, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { setSoundMuted, soundMuted, startBackgroundSound, stopBackgroundSound } from '../lib/sound'

export default function SoundToggle() {
  const [muted, setMuted] = useState(soundMuted)
  useEffect(() => {
    startBackgroundSound()
    const sync = (event) => setMuted(event.detail)
    window.addEventListener('sq:sound-change', sync)
    return () => {
      stopBackgroundSound()
      window.removeEventListener('sq:sound-change', sync)
    }
  }, [])
  function toggle() {
    const next = !muted
    setMuted(next)
    setSoundMuted(next)
  }
  const Icon = muted ? VolumeX : Volume2
  return <button type="button" className="sound-toggle" onClick={toggle} aria-pressed={muted} aria-label={muted ? 'Turn quiz sounds on' : 'Mute quiz sounds'}><Icon size={18} /> {muted ? 'Sound off' : 'Sound on'}</button>
}