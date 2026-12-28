export async function call(path, body, csrf) {
  const response = await fetch(`/api${path}`, body
    ? { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, csrf }) }
    : { credentials: 'same-origin' })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Something went wrong.')
  return result
}