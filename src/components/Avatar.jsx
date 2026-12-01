const files = import.meta.glob('../assets/avatars/*.{png,webp,jpg,svg}', { eager: true, query: '?url', import: 'default' })
const byId = Object.fromEntries(Object.entries(files).map(([p, u]) => [p.split('/').pop().replace(/\.\w+$/, ''), u]))
const COLORS = ['#e3d4fc', '#c8defd', '#e4fae1', '#fee1c2', '#fcd5e5', '#d5f3f3', '#fdf2b3', '#ddd6fe']

export default function Avatar({ id = 'a1', name = '', size = 40, accessory = null }) {
  const url = byId[id]
  const style = { width: size, height: size }
  const decoration = accessory === 'crown' ? '♛' : accessory === 'stars' ? '★' : ''
  if (url) return <span className={'avatar-wrap ' + (accessory || '')} style={style}><img src={url} alt="" className="avatar" style={style} />{decoration&&<i aria-hidden="true">{decoration}</i>}</span>
  const n = (parseInt(id.slice(1), 10) || 1) - 1
  return (
    <span className={'avatar-wrap ' + (accessory || '')} style={style}><span className="avatar" style={{ ...style, background: COLORS[n % COLORS.length], fontSize: size * 0.42 }} aria-hidden="true">{(name[0] || '?').toUpperCase()}</span>{decoration&&<i aria-hidden="true">{decoration}</i>}
    </span>
  )
}
