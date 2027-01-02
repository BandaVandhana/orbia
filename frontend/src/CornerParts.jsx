import { useEffect, useState } from 'react'
import { call } from './social.js'

const THEMES = { sage: '#4a7262', lavender: '#665d7a', peach: '#9c5a3f', sky: '#3f6887' }
const LAYOUTS = { stack: 'One column', grid: 'Grid', journal: 'Journal' }

export function Look({ style, restyle }) {
  return (
    <>
      <p id="theme-label">Theme (colours the whole app)</p>
      <div className="row" role="group" aria-labelledby="theme-label">
        {Object.entries(THEMES).map(([name, colour]) => (
          <button key={name} className={style.theme === name ? 'on' : ''} aria-pressed={style.theme === name} onClick={() => restyle({ theme: name })}>
            <span className="swatch" style={{ background: colour }} /> {name}
          </button>
        ))}
      </div>
      <p id="layout-label">Layout</p>
      <div className="row" role="group" aria-labelledby="layout-label">
        {Object.entries(LAYOUTS).map(([id, label]) => <button key={id} className={style.layout === id ? 'on' : ''} aria-pressed={style.layout === id} onClick={() => restyle({ layout: id })}>{label}</button>)}
      </div>
    </>
  )
}

export function Setup({ data, style, onStart }) {
  const steps = [['Profile picture', style.avatar], ['A line about you', data.bio], ['A first thought', data.posts.length]]
  const done = steps.filter(([, ok]) => ok).length
  if (done === steps.length) return null
  return (
    <div className="card">
      <b>Set up your corner · {done} of {steps.length}</b>
      <p>{steps.map(([label, ok]) => `${ok ? '✓' : '○'} ${label}`).join('  ·  ')}</p>
      <button onClick={onStart}>Add a line about you</button>
    </div>
  )
}

export function Privacy({ data, save, csrf, toast }) {
  const [comments, setComments] = useState(true)
  const [view, setView] = useState(null)
  useEffect(() => { call('/corner-prefs').then((r) => setComments(r.comments)).catch(() => {}) }, [])
  const run = (promise, then) => promise.then(then).catch((e) => toast(e.message))
  const count = (vis) => data.posts.filter((p) => p.vis === vis).length

  return (
    <details className="card">
      <summary>Privacy and sharing</summary>
      <p>Your thoughts: {count('Only me')} only you · {count('My communities')} communities · {count('Public')} public</p>
      <div className="row">
        <button
          aria-pressed={data.found}
          data-confirm={data.found ? undefined : 'Make your corner discoverable? Others will see your name, picture, bio, interests and anything marked for them.'}
          onClick={() => save('found', { value: !data.found })}
        >Discoverable: {data.found ? 'on' : 'off'}</button>
        <button aria-pressed={comments} onClick={() => run(call('/corner-prefs', { comments: !comments }, csrf), (r) => setComments(r.comments))}>Comments: {comments ? 'on' : 'off'}</button>
      </div>
      <p>See what others see:</p>
      <div className="row">
        <button onClick={() => run(call('/corner-preview/public'), (r) => setView({ ...r, who: 'Anyone signed in' }))}>Anyone</button>
        <button onClick={() => run(call('/corner-preview/community'), (r) => setView({ ...r, who: 'Community members' }))}>My communities</button>
      </div>
      {view && (
        <div className="empty" role="status">
          <b>{view.who}</b>
          {!view.visible ? <p>Nothing. Your corner is hidden while Discoverable is off.</p> : (
            <>
              <div className={`who-line theme-${view.theme}`}>
                {view.avatar && <img className="avatar small" src={`/api/people/${view.id}/avatar`} alt="" />}
                <b>{view.name}</b>
              </div>
              <p>{view.bio || 'No bio'}</p>
              <p>Interests: {view.interests.join(', ') || 'none'}</p>
              <p>Thoughts: {view.posts.join(' · ') || 'none'}</p>
              <p>Memories: {view.memories.join(' · ') || 'none'}</p>
            </>
          )}
        </div>
      )}
    </details>
  )
}

export function Thought({ post, csrf, toast, reload, onDelete }) {
  const [editing, setEditing] = useState(false)
  async function submit(e) {
    e.preventDefault()
    try {
      await call(`/thought-edit/${post.id}`, Object.fromEntries(new FormData(e.currentTarget)), csrf)
      await reload()
      setEditing(false)
    } catch (err) {
      toast(err.message)
    }
  }
  if (editing) {
    return (
      <form className="card" onSubmit={submit}>
        <textarea name="text" defaultValue={post.text} required maxLength={1000} aria-label="Edit thought" />
        <select name="vis" defaultValue={post.vis} aria-label="Who can see this"><option>Only me</option><option>My communities</option><option>Public</option></select>
        <div className="row"><button className="go">Save changes</button><button type="button" onClick={() => setEditing(false)}>Cancel</button></div>
      </form>
    )
  }
  return (
    <div className="card">
      <p className="pre">{post.text}</p>
      <div className="row"><small>{post.vis}</small>
      <button className="text" onClick={() => setEditing(true)}>Edit</button>
      <button className="text" data-confirm="Delete this? It can’t be undone." onClick={onDelete}>Delete</button></div>
    </div>
  )
}

export function NewMemory({ csrf, toast, reload }) {
  async function submit(e) {
    e.preventDefault()
    const form = e.currentTarget
    try {
      await call('/memory-new', Object.fromEntries(new FormData(form)), csrf)
      await reload()
      form.reset()
      toast('Memory added. Add photos to it below.')
    } catch (err) {
      toast(err.message)
    }
  }
  return (
    <details className="card">
      <summary>Add a memory yourself</summary>
      <form onSubmit={submit}>
        <input name="title" required maxLength={80} placeholder="Title" aria-label="Memory title" />
        <input name="day" type="date" aria-label="Date" />
        <textarea name="note" maxLength={1000} placeholder="What happened?" aria-label="Note" />
        <button className="go">Save memory</button>
      </form>
    </details>
  )
}