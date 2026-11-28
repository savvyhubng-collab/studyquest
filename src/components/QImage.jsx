import { useEffect, useState } from 'react'
import { imgGet } from '../lib/imgcache'

// Question picture: network first, falls back to the copy saved on the device.
export default function QImage({ q }) {
  const [src, setSrc] = useState(q.image_url)
  useEffect(() => {
    setSrc(q.image_url)
    if (q.image_url && !navigator.onLine) imgGet(q.image_url).then((d) => d && setSrc(d))
  }, [q.image_url])
  if (!q.image_url) return null
  return <img src={src} alt={q.image_alt || ''} className="qimg" loading="lazy"
    onError={() => imgGet(q.image_url).then((d) => d && setSrc(d))} />
}
