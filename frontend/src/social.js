export async function call(path, body, csrf) {
  let response
  try {
    response = await fetch(`/api${path}`, body
    ? { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, csrf }) }
    : { credentials: 'same-origin' })
  } catch {
    throw new Error('Can’t reach ORBIA. Check your connection and try again.')
  }
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || (response.status >= 500 ? 'The server isn’t responding. Wait a moment and try again.' : 'That didn’t work. Refresh and try again.'))
  return result
}