import { supabase } from './supabase'

async function shrink(file, type, maxW = 800) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxW / bmp.width)
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale)
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  return new Promise((res) => c.toBlob(res, type, 0.8))
}

// Resize to max 800px wide and compress (students are often on weak data), then upload.
export async function uploadQuestionImage(file, uid) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file')
  let blob = await shrink(file, 'image/webp')
  if (blob.type !== 'image/webp') blob = await shrink(file, 'image/jpeg')
  if (blob.size > 300 * 1024) throw new Error('The picture is still over 300 KB after shrinking. Use a simpler or smaller image.')
  const path = `${uid}/${crypto.randomUUID()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`
  const { error } = await supabase.storage.from('question-images').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' })
  if (error) throw error
  return supabase.storage.from('question-images').getPublicUrl(path).data.publicUrl
}
