// Keeps question images on the device (IndexedDB) so saved topics work offline.
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('sq-img', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('imgs')
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
})

export async function imgPut(url, data) {
  try {
    const db = await open()
    await new Promise((res, rej) => { const t = db.transaction('imgs', 'readwrite'); t.objectStore('imgs').put(data, url); t.oncomplete = res; t.onerror = () => rej(t.error) })
  } catch { /* storage unavailable */ }
}
export async function imgGet(url) {
  try {
    const db = await open()
    return await new Promise((res, rej) => { const r = db.transaction('imgs').objectStore('imgs').get(url); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error) })
  } catch { return null }
}
export async function imgSave(url) {
  try {
    if (await imgGet(url)) return
    const blob = await (await fetch(url)).blob()
    const data = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(blob) })
    await imgPut(url, data)
  } catch { /* best effort */ }
}
