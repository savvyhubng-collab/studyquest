const MUTE_KEY = 'sq:sound-muted'
const VOLUME_KEY = 'sq:sound-volume'
let ctx
let backgroundUsers = 0
let backgroundTimer
let backgroundTheme = 'adventure'
let unlockBound = false

export const soundMuted = () => localStorage.getItem(MUTE_KEY) === '1'
export const soundVolume = () => {
  const saved = Number(localStorage.getItem(VOLUME_KEY))
  return Number.isFinite(saved) && saved >= 0 ? Math.min(saved, 100) : 45
}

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

function tone(frequency, at, duration, volume, type = 'sine', endFrequency) {
  const audio = audioContext()
  if (!audio || audio.state !== 'running') return
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  const scaledVolume = Math.max(.0001, volume * (soundVolume() / 100))
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, at)
  if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, at + duration)
  gain.gain.setValueAtTime(.0001, at)
  gain.gain.exponentialRampToValueAtTime(scaledVolume, at + .04)
  gain.gain.exponentialRampToValueAtTime(.0001, at + duration)
  oscillator.connect(gain).connect(audio.destination)
  oscillator.start(at)
  oscillator.stop(at + duration + .03)
}

const SOUNDTRACKS = {
  adventure(start) {
    ;[261.63,329.63,392,523.25,392,329.63,293.66,392].forEach((note, i) => tone(note,start+i*.38,.3,.022,'triangle'))
    tone(130.81,start,1.2,.014,'sine'); tone(146.83,start+1.52,1.2,.012,'sine')
  },
  space(start) {
    ;[220,329.63,440,659.25,523.25,392].forEach((note, i) => tone(note,start+i*.58,.62,.018,'sine',note*1.012))
    tone(73.42,start,2.8,.014,'sine',82.41); tone(880,start+2.7,.8,.009,'sine',1320)
  },
  underwater(start) {
    ;[196,246.94,293.66,369.99,293.66,246.94].forEach((note, i) => tone(note,start+i*.55,.7,.018,'sine',note*.985))
    tone(98,start,2.5,.013,'sine',110); tone(523.25,start+1.2,1.1,.007,'sine',392)
  },
  nature(start) {
    ;[293.66,369.99,440,587.33,440,369.99,329.63].forEach((note, i) => tone(note,start+i*.43,.34,.019,'triangle'))
    tone(146.83,start,1.35,.011,'sine'); tone(659.25,start+.9,.16,.008,'sine'); tone(783.99,start+1.12,.14,.007,'sine')
  },
}

function scheduleBackgroundPhrase() {
  const audio = audioContext()
  if (!audio || audio.state !== 'running' || soundMuted() || backgroundUsers === 0) return
  ;(SOUNDTRACKS[backgroundTheme] || SOUNDTRACKS.adventure)(audio.currentTime + .06)
}

function beginBackgroundLoop() {
  if (backgroundTimer || soundMuted() || backgroundUsers === 0) return
  const audio = audioContext()
  if (!audio) return
  const begin = () => {
    if (soundMuted() || backgroundUsers === 0 || backgroundTimer) return
    scheduleBackgroundPhrase()
    backgroundTimer = setInterval(scheduleBackgroundPhrase, 3900)
  }
  if (audio.state === 'running') begin()
  else audio.resume().then(begin).catch(() => {})
}

function unlockBackground() { unlockBound = false; beginBackgroundLoop() }

export function startBackgroundSound(theme = 'adventure') {
  backgroundTheme = theme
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

export function setBackgroundTheme(theme) {
  if (!SOUNDTRACKS[theme] || theme === backgroundTheme) return
  backgroundTheme = theme
  stopBackgroundLoop()
  if (backgroundUsers > 0 && !soundMuted()) beginBackgroundLoop()
}

export function stopBackgroundSound() {
  backgroundUsers = Math.max(0, backgroundUsers - 1)
  if (backgroundUsers === 0) stopBackgroundLoop()
}

export function setSoundMuted(muted) {
  localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  if (muted) stopBackgroundLoop()
  else if (backgroundUsers > 0) beginBackgroundLoop()
  window.dispatchEvent(new CustomEvent('sq:sound-change', { detail: { muted, volume: soundVolume() } }))
}

export function setSoundVolume(volume) {
  const next = Math.max(0, Math.min(100, Number(volume)))
  localStorage.setItem(VOLUME_KEY, String(next))
  window.dispatchEvent(new CustomEvent('sq:sound-change', { detail: { muted: soundMuted(), volume: next } }))
}

const PATTERNS = {
  select: [[520,.045,.08]], move: [[390,.04,.06],[520,.05,.06]], submit: [[440,.07,.08],[660,.08,.08],[880,.12,.1]],
  success: [[523,.09,.08],[659,.09,.08],[784,.16,.1]], finish: [[330,.08,.08],[440,.09,.08],[550,.14,.1]],
}

export function playSound(name) {
  if (soundMuted() || !PATTERNS[name]) return
  const audio = audioContext()
  if (!audio) return
  const play = () => { let at=audio.currentTime; for (const [frequency,duration,volume] of PATTERNS[name]) { tone(frequency,at,duration,volume); at += duration*.72 } }
  if (audio.state === 'running') play()
  else audio.resume().then(play).catch(() => {})
}
