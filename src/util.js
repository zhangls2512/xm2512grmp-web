export function base64url(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  bytes.forEach(item => {
    binary += String.fromCharCode(item)
  })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/, '')
}
export function time(time) {
  const date = new Date(time)
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0') + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0') + ':' + String(date.getSeconds()).padStart(2, '0')
}
export function saveFile(content, filename) {
  const blob = new Blob([content])
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
export async function getCookie(key) {
  const res = await cookieStore.get(key)
  if (res) {
    return res.value
  } else {
    return ''
  }
}
export async function setCookie(key, value, expires) {
  await cookieStore.set({
    name: key,
    value: value,
    expires: expires,
    sameSite: 'strict'
  })
}
export async function deleteCookie(key) {
  await cookieStore.delete(key)
}