import { useEffect, useRef, useState } from 'react'
import { animationsEnabled } from '../lib/preferences'

export default function CountUp({ value = 0, prefix = '', suffix = '', className = '', duration = 850 }) {
  const target = Number(value) || 0
  const [display, setDisplay] = useState(() => animationsEnabled() ? 0 : target)
  const [enabled, setEnabled] = useState(animationsEnabled)
  const frame = useRef(null)
  const current = useRef(display)

  useEffect(() => {
    const sync = () => setEnabled(animationsEnabled())
    window.addEventListener('sq:animation-change', sync)
    return () => window.removeEventListener('sq:animation-change', sync)
  }, [])

  useEffect(() => {
    if (frame.current) cancelAnimationFrame(frame.current)
    if (!enabled || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      current.current = target
      setDisplay(target)
      return undefined
    }

    const startValue = current.current
    const difference = target - startValue
    if (!difference) return undefined
    const startedAt = performance.now()
    const tick = (now) => {
      const progress = Math.min(1, (now - startedAt) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = Math.round(startValue + difference * eased)
      current.current = next
      setDisplay(next)
      if (progress < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => frame.current && cancelAnimationFrame(frame.current)
  }, [target, enabled, duration])

  return <span className={className}>{prefix}{display.toLocaleString()}{suffix}</span>
}