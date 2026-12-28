import { useCallback, useEffect, useState } from 'react'
import { call } from './social.js'

export default function People({ csrf, openId, onOpen }) {
  const [people, setPeople] = useState(null)
  const [corner, setCorner] = useState(null)
  const [message, setMessage] = useState('')

  const run = useCallback(async (path, body) => {
    try {
      const result = await call(path, body, csrf)
      setMessage('')
      if (result.people) setPeople(result.people)
      else if (result.posts) setCorner(result)
      return true
    } catch (e) {
      setMessage(e.message)
      return false
    }
  }, [csrf])

  useEffect(() => { setCorner(null); run(openId ? `/people/${openId}` : '/people') }, [openId, run])

  if (!openId) {
    return (
      <>
        <h1>People</h1>
        {message && <p className="error">{message}</p>}
        {people && !people.length && <p>No public corners yet. Turn on “Discoverable” in your Corner to be the first.</p>}
        {people?.map((p) => (
          <div className="card row" key={p.id}>
            {p.avatar && <img className="avatar small" src={`/api/people/${p.id}/avatar`} alt="" />}
            <b>{p.name}</b>
            <small>{p.shared.length ? `Also in ${p.shared.join(', ')}` : ''}</small>
            <button onClick={() => onOpen(p.id)}>Visit corner</button>
          </div>
        ))}
      </>
    )
  }

  if (!corner) return <p>{message || 'Loading…'}</p>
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
      {!corner.posts.length && <p>Nothing shared with you yet.</p>}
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
                {c.canDelete && <button className="text" onClick={() => run(`/comments/${c.id}/delete`, {})}>Delete</button>}
                {!c.own && <button className="text" onClick={async () => { if (await run(`/comments/${c.id}/report`, {})) setMessage('Comment reported.') }}>Report</button>}
              </div>
            ))}
            <form className="row" onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget
              if (await run(`/thoughts/${post.id}/comment`, { text: form.text.value })) form.reset()
            }}>
              <input name="text" maxLength={300} placeholder="Add a kind comment" aria-label="Comment" />
              <button>Send</button>
            </form>
          </div>
        ))}
      </div>
      {!corner.own && <button onClick={async () => { if (await run(`/people/${corner.id}/report`, {})) onOpen(null) }}>Report and block</button>}
    </div>
  )
}