const KEY = 'sq:sound-muted'
let ctx
let backgroundUsers = 0
let backgroundTimer
let unlockBound = false

export const soundMuted = () => localStorage.getItem(KEY) === '1'

const audioContext = () => {
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return null
  ctx ||= new AudioCtx()
  return ctx
}

const stopBackgroundLoop = () => {
  if (backgroundTimer) clearInterval(backgroundTimer)
  backgroundTimer = null
}

function tone(frequency, at, duration, volume, type = 'sine') {
  const audio = audioContext()
  if (!audio || audio.state !== 'running') return
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, at)
  gain.gain.setValueAtTime(.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + .025)
  gain.gain.exponentialRampToValueAtTime(.0001, at + duration)
  oscillator.connect(gain).connect(audio.destination)
  oscillator.start(at)
  oscillator.stop(at + duration + .02)
}

function scheduleBackgroundPhrase() {
  const audio = audioContext()
  if (!audio || audio.state !== 'running' || soundMuted() || backgroundUsers === 0) return
  const start = audio.currentTime + .05
  // A calm C-major pentatonic loop: playful enough for a game, sparse enough for concentration.
  const melody = [261.63, 329.63, 392, 523.25, 392, 329.63, 293.66, 392]
  melody.forEach((note, i) => tone(note, start + i * .38, .28, .009, 'triangle'))
  tone(130.81, start, 1.05, .006)
  tone(146.83, start + 1.52, 1.05, .005)
}

function beginBackgroundLoop() {
  if (backgroundTimer || soundMuted() || backgroundUsers === 0) return
  const audio = audioContext()
  if (!audio) return
  const begin = () => {
    if (soundMuted() || backgroundUsers === 0 || backgroundTimer) return
    scheduleBackgroundPhrase()
    backgroundTimer = setInterval(scheduleBackgroundPhrase, 3200)
  }
  if (audio.state === 'running') begin()
  else audio.resume().then(begin).catch(() => {})
}

function unlockBackground() {
  unlockBound = false
  beginBackgroundLoop()
}

export function startBackgroundSound() {
  backgroundUsers += 1
  if (soundMuted()) return
  beginBackgroundLoop()
  const audio = audioContext()
  if (audio?.state !== 'running' && !unlockBound) {
    unlockBound = true
    window.addEventListener('pointerdown', unlockBackground, { once: true })
    window.addEventListener('keydown', unlockBackground, { once: true })
  }
}

export function stopBackgroundSound() {
  backgroundUsers = Math.max(0, backgroundUsers - 1)
  if (backgroundUsers === 0) stopBackgroundLoop()
}

export function setSoundMuted(muted) {
  localStorage.setItem(KEY, muted ? '1' : '0')
  if (muted) stopBackgroundLoop()
  else if (backgroundUsers > 0) beginBackgroundLoop()
  window.dispatchEvent(new CustomEvent('sq:sound-change', { detail: muted }))
}

const PATTERNS = {
  select: [[520, .045, .035]],
  move: [[390, .04, .025], [520, .05, .025]],
  submit: [[440, .07, .04], [660, .08, .04], [880, .12, .05]],
  success: [[523, .09, .04], [659, .09, .04], [784, .16, .05]],
  finish: [[330, .08, .04], [440, .09, .04], [550, .14, .05]],
}

export function playSound(name) {
  if (soundMuted() || !PATTERNS[name]) return
  const audio = audioContext()
  if (!audio) return
  const play = () => {
    let at = audio.currentTime
    for (const [frequency, duration, volume] of PATTERNS[name]) {
      tone(frequency, at, duration, volume)
      at += duration * .72
    }
  }
  if (audio.state === 'running') play()
  else audio.resume().then(play).catch(() => {})
}