import { useCallback, useEffect, useState } from 'react'
import { call } from './social.js'
import { Empty, Loading } from './States.jsx'
import MemoryAlbum from './MemoryAlbum.jsx'
import Connections from './Connections.jsx'

export default function People({ csrf, openId, onOpen }) {
  const [corner, setCorner] = useState(null)
  const [message, setMessage] = useState('')

  const run = useCallback(async (path, body) => {
    try {
      const result = await call(path, body, csrf)
      setMessage('')
      if (result.posts) setCorner(result)
      return true
    } catch (e) {
      setMessage(e.message)
      return false
    }
  }, [csrf])

  useEffect(() => { setCorner(null); if (openId) run(`/people/${openId}`) }, [openId, run])

  if (!openId) return <Connections csrf={csrf} onVisit={onOpen} />

  if (!corner) return message ? <Empty action="All people" onAction={() => onOpen(null)}>{message}</Empty> : <Loading />
  return (
    <div className={`layout-${corner.layout}`}>
      <button onClick={() => onOpen(null)}>← All people</button>
      <div className={`cover theme-${corner.theme}`}>
        {corner.cover && <img className="banner" src={`/api/people/${corner.id}/cover`} alt="" />}
        {corner.avatar && <img className="avatar" src={`/api/people/${corner.id}/avatar`} alt="" />}
        <h1>{corner.name}</h1>
        <p>{corner.bio}</p>
        <small>{corner.interests.join(' · ')}</small>
      </div>
      {message && <p className="error">{message}</p>}
      {!corner.posts.length && !corner.memories.length && <p>Nothing shared with you yet.</p>}
      {!corner.own && corner.memories.map((m) => (
        <div className="card" key={`m${m.id}`}>
          <h3>{m.title}</h3>
          {m.day && <small>{new Date(`${m.day}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</small>}
          <MemoryAlbum memories={[m]} base={`/api/people/${corner.id}/photos`} own={false} />
          <p>{m.note}</p>
        </div>
      ))}
      <div className="posts">
        {corner.posts.map((post) => (
          <div className="card" key={post.id}>
            <p>{post.text}</p>
            {corner.own
              ? <small>{post.vis} · {post.count} ♥ (only you see this)</small>
              : <button className={post.reacted ? 'on' : ''} aria-pressed={post.reacted} onClick={() => run(`/thoughts/${post.id}/react`, {})}>♥ {post.reacted ? 'Loved' : 'Love'}</button>}
            {post.comments.map((c) => (
              <div className="row" key={c.id}>
                <span><b>{c.own ? 'You' : c.name}:</b> {c.text}</span>
                {c.canDelete && <button className="text" onClick={() => run(`/comments/${c.id}/delete`, {})} data-confirm="Delete this? It can’t be undone.">Delete</button>}
                {!c.own && <button className="text" onClick={async () => { if (await run(`/comments/${c.id}/report`, {})) setMessage('Comment reported.') }}>Report</button>}
              </div>
            ))}
            {!corner.commentsOn ? <small>Comments are off.</small> : <form className="row" onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget
              if (await run(`/thoughts/${post.id}/comment`, { text: form.text.value })) form.reset()
            }}>
              <input name="text" maxLength={300} placeholder="Add a kind comment" aria-label="Comment" />
              <button>Send</button>
            </form>}
          </div>
        ))}
      </div>
      {!corner.own && <button onClick={async () => { if (await run(`/people/${corner.id}/report`, {})) onOpen(null) }} data-confirm="Report and block this person?">Report and block</button>}
    </div>
  )
}