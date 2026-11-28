export default function LevelShield({ level }) {
  return (
    <svg viewBox="0 0 64 74" width="56" height="64" aria-hidden="true">
      <path d="M32 2 58 12v22c0 18-12 30-26 36C18 64 6 52 6 34V12z" fill="#5a2efc" stroke="#ffc233" strokeWidth="4" strokeLinejoin="round" />
      <path d="m32 17 4.6 9.4 10.4 1.5-7.5 7.3 1.8 10.3-9.3-4.9-9.3 4.9 1.8-10.3-7.5-7.3 10.4-1.5z" fill="#ffc233" />
      <rect x="8" y="52" width="48" height="17" rx="4" fill="#ff8a1f" />
      <text x="32" y="64.5" textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff">Lv. {level}</text>
    </svg>
  )
}
