import { useEffect, useState } from 'react'
import { animationsEnabled } from '../lib/preferences'

const items = {
  nature: [
    ['butterfly butterfly-one', '<i></i><b></b><i></i>'], ['butterfly butterfly-two', '<i></i><b></b><i></i>'],
    ['bird bird-one', '<i></i><b></b><i></i>'], ['bird bird-two', '<i></i><b></b><i></i>'],
    ['leaf-sway leaf-one', '<i></i><i></i><i></i>'], ['leaf-sway leaf-two', '<i></i><i></i><i></i>'],
  ],
  underwater: [
    ['bubble-stream bubbles-one', '<i></i><i></i><i></i><i></i>'], ['bubble-stream bubbles-two', '<i></i><i></i><i></i>'],
    ['swimmer fish-one', '🐠'], ['swimmer fish-two', '🐟'],
  ],
  space: [
    ['star-field stars-one', '<i></i><i></i><i></i><i></i>'], ['star-field stars-two', '<i></i><i></i><i></i>'], ['spacecraft', '🚀'],
  ],
  adventure: [
    ['cloud cloud-one', '<i></i>'], ['cloud cloud-two', '<i></i>'], ['sparkle-field', '<i></i><i></i><i></i><i></i>'],
  ],
}

export default function ThemeMotion({ theme }) {
  const [enabled, setEnabled] = useState(animationsEnabled)
  useEffect(() => {
    const sync = () => setEnabled(animationsEnabled())
    window.addEventListener('sq:animation-change', sync)
    return () => window.removeEventListener('sq:animation-change', sync)
  }, [])
  if (!enabled) return null
  return <div className={`theme-motion motion-${theme}`} aria-hidden="true">
    {(items[theme] || items.adventure).map(([className, markup], index) =>
      <span key={index} className={className} dangerouslySetInnerHTML={{ __html: markup }} />)}
  </div>
}
