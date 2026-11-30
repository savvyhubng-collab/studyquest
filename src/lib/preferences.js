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