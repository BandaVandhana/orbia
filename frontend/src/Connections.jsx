import { useCallback, useEffect, useState } from 'react'
import { call } from './social.js'
import { Empty, Loading } from './States.jsx'

export default function Connections({ csrf, onVisit }) {
  const [info, setInfo] = useState(null)
  const [chat, setChat] = useState(null)
  const [messages, setMessages] = useState([])
  const [status, setStatus] = useState('')
  const [previews, setPreviews] = useState({})
  const [query, setQuery] = useState('')
  useEffect(() => { call('/previews').then((r) => setPreviews(r.previews)).catch(() => {}) }, [])

  const run = useCallback(async (path, body) => {
    try {
      const result = await call(path, body, csrf)
      if (result.people) setInfo(result)
      if (result.messages) setMessages(result.messages)
      setStatus('')
      return true
    } catch (e) {
      setStatus(e.message)
      return false
    }
  }, [csrf])

  useEffect(() => {
    const load = () => run(chat ? `/dm/${chat.id}` : '/connections')
    load()
    const timer = setInterval(load, chat ? 4000 : 8000)
    return () => clearInterval(timer)
  }, [chat, run])

  const act = (id, action) => run(`/connections/${id}/${action}`, {})

  if (chat) {
    return (
      <>
        <button onClick={() => { setChat(null); setMessages([]) }}>← People</button>
        <div className="row between"><h1>{chat.name}</h1>
          <button className="text" data-confirm="Block this person? You won’t see each other." onClick={async () => { if (await run(`/connections/${chat.id}/block`, {})) { setChat(null); setMessages([]) } }}>Block</button></div>
        {!messages.length && <p>No messages yet.</p>}
        {messages.map((m) => (
          <div className="card" key={m.id}>
            <b>{m.own ? 'You' : chat.name}:</b> {m.text}
            {!m.own && <button className="text" onClick={async () => { if (await run(`/dm-report/${m.id}`, {})) setStatus('Message reported.') }}> Report</button>}
          </div>
        ))}
        <form className="row" onSubmit={async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          if (await run(`/dm/${chat.id}`, { text: form.text.value })) form.reset()
        }}>
          <input name="text" required autoFocus autoComplete="off" maxLength={500} placeholder="Write a message" aria-label="Message" />
          <button className="go">Send</button>
        </form>
        {status && <p>{status}</p>}
      </>
    )
  }

  if (!info) return status ? <p className="error" role="alert">{status}</p> : <Loading />

  const card = (p) => (
    <div className="card" key={p.id}>
      <div className={`who-line theme-${previews[p.id]?.theme || 'sage'}`}>
        {previews[p.id]?.avatar && <img loading="lazy" className="avatar small" src={`/api/people/${p.id}/avatar`} alt="" />}
        <b>{p.name}</b>
      </div>
      {previews[p.id]?.bio && <p>{previews[p.id].bio}</p>}
      {previews[p.id]?.thoughts.map((t) => <p key={t}><small>“{t}”</small></p>)}
      <p>{p.common.length ? `You both like ${p.common.join(', ')}` : 'No shared interests yet'}</p>
      {p.interests.length > 0 && <p><small>Into {p.interests.join(', ')}</small></p>}
      {p.mutual > 0 && <p><small>{p.mutual} mutual {p.mutual === 1 ? 'connection' : 'connections'}</small></p>}
      {p.last && <p><small>{p.last}</small></p>}
      {p.circles.length > 0 && <p><small>Both in {p.circles.join(', ')}</small></p>}
      <div className="row">
        {p.canRequest && <button className="go" onClick={() => act(p.id, 'request')}>Connect</button>}
        {p.status === 'sent' && <><small>Request sent</small><button onClick={() => act(p.id, 'remove')}>Withdraw</button></>}
        {p.status === 'incoming' && <><button className="go" onClick={() => act(p.id, 'accept')}>Accept</button><button onClick={() => act(p.id, 'decline')}>Decline</button></>}
        {p.status === 'connected' && <><button className="go" onClick={() => setChat(p)}>Message{p.unread > 0 && ` (${p.unread} new)`}</button><button onClick={() => act(p.id, 'remove')} data-confirm="Disconnect from this person?">Disconnect</button></>}
        {p.visitable && <button onClick={() => onVisit(p.id)}>Visit corner</button>}
        <button className="text" onClick={() => act(p.id, 'block')} data-confirm="Block this person? You won’t see each other.">Block</button>
      </div>
    </div>
  )
  const section = (title, list) => list.length > 0 && <><h2>{title}</h2>{list.map(card)}</>
  const q = query.trim().toLowerCase()
  const by = (s) => info.people.filter((p) => p.status === s && [p.name, ...p.interests, ...p.common, ...p.circles].join(' ').toLowerCase().includes(q))

  return (
    <>
      <h1>People</h1>
      {status && <p className="error">{status}</p>}
      <label>Who can send me requests
        <select value={info.requests} onChange={(e) => run('/connections/privacy', { requests: e.target.value })}>
          {['Everyone', 'My communities', 'Nobody'].map((x) => <option key={x}>{x}</option>)}
        </select>
      </label>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, shared interest or community" aria-label="Search people" />
      {section('Requests for you', by('incoming'))}
      {section('Your connections', by('connected'))}
      {section('Discover', [...by('none'), ...by('sent')])}
      {!info.people.length && <p>Nobody to show yet. People appear when they turn on “Discoverable”.</p>}
      {q && info.people.length > 0 && !info.people.some((p) => [p.name, ...p.interests, ...p.common, ...p.circles].join(' ').toLowerCase().includes(q)) && <Empty action="Clear search" onAction={() => setQuery('')}>No one matches that search.</Empty>}
      {info.blocked.length > 0 && <h2>Blocked</h2>}
      {info.blocked.map((b) => (
        <div className="row" key={b.id}>{b.name}<button onClick={async () => { await call(`/unblock/${b.id}`, {}, csrf); run('/connections') }}>Unblock</button></div>
      ))}
    </>
  )
}