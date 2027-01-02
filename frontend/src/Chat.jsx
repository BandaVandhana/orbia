import { useCallback, useEffect, useRef, useState } from 'react'

export default function Chat({ planId, csrf }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [status, setStatus] = useState('')

  const list = useRef(null)
  const newest = messages.at(-1)?.id
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [newest, open])

  const call = useCallback(async (path, body) => {
    try {
      const response = await fetch(`/api${path}`, body
        ? { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, csrf }) }
        : { credentials: 'same-origin' })
      if (!response.ok) throw new Error('failed')
      setMessages((await response.json()).messages)
      return true
    } catch {
      setStatus('Couldn’t reach the discussion. Try again.')
      return false
    }
  }, [csrf])

  useEffect(() => {
    if (!open) return undefined
    const load = () => call(`/plans/${planId}/messages`)
    load()
    const timer = setInterval(load, 4000)
    return () => clearInterval(timer)
  }, [open, planId, call])

  async function send(event) {
    event.preventDefault()
    const form = event.currentTarget
    const text = form.text.value.trim()
    if (text && await call(`/plans/${planId}/messages`, { text })) { form.reset(); setStatus('') }
  }

  if (!open) return <button onClick={() => setOpen(true)}>Open discussion</button>
  return (
    <div>
      <button onClick={() => setOpen(false)}>Close discussion</button>
      {!messages.length && <p>No messages yet. Say hello.</p>}
      <div ref={list} style={{ maxHeight: 260, overflowY: 'auto' }}>
      {messages.map((m) => (
        <div className="row" key={m.id}>
          <span><b>{m.own ? 'You' : m.name}:</b> {m.text}</span>
          {m.canDelete && <button className="text" onClick={() => call(`/messages/${m.id}/delete`, {})} data-confirm="Delete this? It can’t be undone.">Delete</button>}
          {!m.own && <button className="text" onClick={async () => { if (await call(`/messages/${m.id}/report`, {})) setStatus('Message reported.') }}>Report</button>}
        </div>
      ))}
      </div>
      <form className="row" onSubmit={send}>
        <input name="text" required autoComplete="off" maxLength={500} placeholder="Message the group" aria-label="Message the group" />
        <button className="go">Send</button>
      </form>
      {status && <small>{status}</small>}
    </div>
  )
}