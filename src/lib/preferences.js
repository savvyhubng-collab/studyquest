const ANIMATION_KEY = 'sq:animations-enabled'
export const animationsEnabled = () => localStorage.getItem(ANIMATION_KEY) !== '0'
export function setAnimationsEnabled(enabled) {
  localStorage.setItem(ANIMATION_KEY, enabled ? '1' : '0')
  window.dispatchEvent(new CustomEvent('sq:animation-change', { detail: enabled }))
}

const FEEDBACK_KEY = 'sq:practice-feedback'
export const practiceFeedbackEnabled = () => localStorage.getItem(FEEDBACK_KEY) !== '0'
export function setPracticeFeedbackEnabled(enabled) {
  localStorage.setItem(FEEDBACK_KEY, enabled ? '1' : '0')
  window.dispatchEvent(new CustomEvent('sq:feedback-change', { detail: enabled }))
}
const DAILY_GOAL_KEY = 'sq:daily-question-goal'
export const dailyQuestionGoal = () => {
  const saved = Number(localStorage.getItem(DAILY_GOAL_KEY))
  return [5, 10, 20, 30].includes(saved) ? saved : 10
}
export function setDailyQuestionGoal(goal) {
  const value = [5, 10, 20, 30].includes(Number(goal)) ? Number(goal) : 10
  localStorage.setItem(DAILY_GOAL_KEY, String(value))
  window.dispatchEvent(new CustomEvent('sq:daily-goal-change', { detail: value }))
}

const TEXT_SIZE_KEY = 'sq:text-size'
const CONTRAST_KEY = 'sq:high-contrast'
const READ_ALOUD_KEY = 'sq:read-aloud'
export const textSize = () => ['normal', 'large', 'extra-large'].includes(localStorage.getItem(TEXT_SIZE_KEY)) ? localStorage.getItem(TEXT_SIZE_KEY) : 'normal'
export const highContrastEnabled = () => localStorage.getItem(CONTRAST_KEY) === '1'
export const readAloudEnabled = () => localStorage.getItem(READ_ALOUD_KEY) === '1'
export function setTextSize(value) {
  const size = ['normal', 'large', 'extra-large'].includes(value) ? value : 'normal'
  localStorage.setItem(TEXT_SIZE_KEY, size)
  window.dispatchEvent(new CustomEvent('sq:accessibility-change'))
}
export function setHighContrastEnabled(enabled) {
  localStorage.setItem(CONTRAST_KEY, enabled ? '1' : '0')
  window.dispatchEvent(new CustomEvent('sq:accessibility-change'))
}
export function setReadAloudEnabled(enabled) {
  localStorage.setItem(READ_ALOUD_KEY, enabled ? '1' : '0')
  window.dispatchEvent(new CustomEvent('sq:accessibility-change'))
}
