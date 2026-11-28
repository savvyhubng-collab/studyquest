// Students without email sign up with a username. Supabase Auth needs an email, so we map
// "username" to "username@<domain>". Use a domain you control (no mail is ever sent to it
// as long as "Confirm email" is off).
export const STUDENT_DOMAIN = import.meta.env.VITE_STUDENT_EMAIL_DOMAIN || 'students.studyquest.app'
export const USERNAME_RE = /^[a-z0-9._]{3,20}$/
export const isUsername = (s) => USERNAME_RE.test(s.trim().toLowerCase())
export const toLoginEmail = (s) => {
  const v = s.trim().toLowerCase()
  return v.includes('@') ? v : `${v}@${STUDENT_DOMAIN}`
}
export const usernameOf = (email = '') => (email.endsWith('@' + STUDENT_DOMAIN) ? email.split('@')[0] : null)
