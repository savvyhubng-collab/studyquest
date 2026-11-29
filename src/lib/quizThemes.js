import adventure from '../assets/quiz-adventure-v2.webp'
import space from '../assets/quiz-space.webp'
import underwater from '../assets/quiz-underwater.webp'
import nature from '../assets/quiz-nature.webp'

export const QUIZ_THEMES = [
  { id: 'adventure', name: 'Adventure', description: 'Climb the golden path to the castle.', image: adventure },
  { id: 'space', name: 'Space exploration', description: 'Journey across the stars to the space academy.', image: space },
  { id: 'underwater', name: 'Underwater', description: 'Explore a glowing coral kingdom.', image: underwater },
  { id: 'nature', name: 'Nature', description: 'Follow the forest trail to the treehouse.', image: nature },
]

export const quizThemeKey = (userId) => `studyquest:quiz-theme:${userId || 'guest'}`

export function getQuizTheme(userId) {
  const saved = localStorage.getItem(quizThemeKey(userId))
  return QUIZ_THEMES.find((theme) => theme.id === saved) || QUIZ_THEMES[0]
}

export function saveQuizTheme(userId, themeId) {
  const theme = QUIZ_THEMES.find((item) => item.id === themeId) || QUIZ_THEMES[0]
  localStorage.setItem(quizThemeKey(userId), theme.id)
  window.dispatchEvent(new CustomEvent('quiz-theme-change', { detail: theme.id }))
  return theme
}
