const ANIMATION_KEY = 'sq:animations-enabled'
export const animationsEnabled = () => localStorage.getItem(ANIMATION_KEY) !== '0'
export function setAnimationsEnabled(enabled) {
  localStorage.setItem(ANIMATION_KEY, enabled ? '1' : '0')
  window.dispatchEvent(new CustomEvent('sq:animation-change', { detail: enabled }))
}
