import { useCallback, useEffect, useState } from 'react'
import { call } from './social.js'
import { AREAS } from './PlanMap.jsx'
import { Empty, Loading } from './States.jsx'

export default function Communities({ csrf }) {
  const [list, setList] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [page, setPage] = useState(null)
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [mine, setMine] = useState(false)

  const run = useCallback(async (path, body) => {
    try {
      const result = await call(path, body, csrf)
      if (result.list) setList(result.list)
      if (result.page) setPage(result.page)
      setStatus('')
      return result
    } catch (e) {
      setStatus(e.message)
      return null
    }
  }, [csrf])

  useEffect(() => {
    const load = () => run(openId ? `/communities/${openId}` : '/communities')
    load()
    const timer = setInterval(load, 8000)
    return () => clearInterval(timer)
  }, [openId, run])

  const act = (action, body = {}) => run(`/communities/${openId}/${action}`, body)
  const send = (handler) => async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    if (await handler(Object.fromEntries(new FormData(form)))) form.reset()
  }

  if (!openId) {
    return (
      <>
        <h1>Communities</h1>
        {status && <p className="error">{status}</p>}
        <details className="card">
          <summary>Start a community</summary>
          <form onSubmit={send((f) => run('/communities', f))}>
            <input name="name" maxLength={50} required placeholder="Name" aria-label="Name" />
            <textarea name="about" maxLength={300} required placeholder="What is it about?" aria-label="Description" />
            <button className="go">Create</button>
          </form>
        </details>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search communities" aria-label="Search communities" />
        <div className="row"><button className={mine ? 'chip selected' : 'chip'} aria-pressed={mine} onClick={() => setMine(!mine)}>Joined only</button></div>
        {!list && !status && <Loading label="Loading communities" />}
        {list && !list.some((c) => (!mine || c.joined) && `${c.name} ${c.about} ${c.match.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())) && <Empty>No communities match. Start one above.</Empty>}
        {(list || []).filter((c) => (!mine || c.joined) && `${c.name} ${c.about} ${c.match.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())).map((c) => (
          <div className="card" key={c.id}>
            <h3>{c.name}</h3><p>{c.about}</p>
            <small>{c.count} {c.count === 1 ? 'member' : 'members'}{c.joined ? ' · Joined ✓' : ''}{c.upcoming > 0 && ` · ${c.upcoming} upcoming`}</small>
            {c.match.length > 0 && <p><small>Matches your interest in {c.match.join(', ')}</small></p>}
            {c.next && <p><small>Next outing: {c.next.title}, {new Date(c.next.when).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</small></p>}
            <div className="row"><button onClick={() => { setPage(null); setOpenId(c.id); window.scrollTo(0, 0) }}>Open</button></div>
          </div>
        ))}
      </>
    )
  }

  if (!page) return status ? <Empty action="All communities" onAction={() => setOpenId(null)}>{status}</Empty> : <Loading />

  async function host(f) {
    const before = await run('/plans', f)
    if (!before) return false
    const mine = before.plans.find((p) => p.own && p.title === f.title.trim())
    return mine ? act('outing', { plan: mine.id }) : false
  }
  const entry = (p) => (
    <div>
      <p><b>{p.own ? 'You' : p.name}:</b> {p.text}</p>
      {p.reported && <small className="error">Reported. Review and delete if it breaks the rules. </small>}
      {p.canDelete && <button className="text" onClick={() => act('delete', { post: p.id })} data-confirm="Delete this? It can’t be undone.">Delete</button>}
      {!p.own && <button className="text" onClick={async () => { if (await act('report', { post: p.id })) setStatus('Reported.') }}>Report</button>}
    </div>
  )

  return (
    <>
      <button onClick={() => setOpenId(null)}>← All communities</button>
      <div className="cover"><h1>{page.name}</h1><p>{page.about}</p><small>Rules: {page.rules}</small></div>
      {status && <p className="error">{status}</p>}
      <div className="row">
        {page.member && <button data-confirm="Leave this community?" onClick={() => act('leave')}>Leave</button>}
        {!page.member && !page.banned && <button className="go" onClick={() => act('join')}>Join</button>}
        {page.banned && <small>A moderator removed you from this community.</small>}
        <small>{page.count} members</small>
      </div>
      {page.mod && (
        <details className="card">
          <summary>Moderator tools</summary>
          <form onSubmit={(e) => { e.preventDefault(); act('edit', Object.fromEntries(new FormData(e.currentTarget))).then((ok) => ok && setStatus('Saved.')) }}>
            <textarea name="about" defaultValue={page.about} aria-label="Description" />
            <textarea name="rules" defaultValue={page.rules} aria-label="Rules" />
            <button>Save</button>
          </form>
        </details>
      )}

      <h2>Outings</h2>
      {page.outings.map((o) => (
        <div className="card" key={o.id}>
          <h3>{o.title}</h3>
          <p>{new Date(o.when).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · {o.area}</p>
          {o.own ? <small>You’re hosting. Manage it in Plans.</small>
            : o.status ? <small>{o.status === 'pending' ? 'Waiting for the host' : 'You’re in. Details are in Plans.'}</small>
              : <button className="go" onClick={async () => { if (await run(`/plans/${o.id}/join`, {})) run(`/communities/${openId}`) }}>Request to join</button>}
        </div>
      ))}
      {!page.outings.length && <p>No upcoming outings.</p>}
      {page.member && (
        <details className="card">
          <summary>Create an outing</summary>
          <form onSubmit={send(host)}>
            <input name="title" required maxLength={80} placeholder="Title" aria-label="Title" />
            <input name="when" type="datetime-local" required aria-label="Day and time" />
            <select name="area" aria-label="Area">{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
            <input name="where" required placeholder="Public meeting place" aria-label="Meeting place" />
            <select name="size" aria-label="Group size" defaultValue="6"><option>4</option><option>6</option><option>10</option></select>
            <input type="hidden" name="t" value={page.topic} />
            <button className="go">Publish outing</button>
          </form>
        </details>
      )}

      <h2>Discussion</h2>
      {!page.member && !page.mod && <p>Join to read and post.</p>}
      {page.member && (
        <form className="row" onSubmit={send((f) => act('post', f))}>
          <input name="text" maxLength={500} required placeholder="Start a discussion" aria-label="New post" />
          <button className="go">Post</button>
        </form>
      )}
      {page.posts.map((p) => (
        <div className="card" key={p.id}>
          {entry(p)}
          <div style={{ marginLeft: 18 }}>{p.replies.map((r) => <div key={r.id}>{entry(r)}</div>)}</div>
          {page.member && (
            <form className="row" onSubmit={send((f) => act('post', { ...f, parent: p.id }))}>
              <input name="text" maxLength={500} required placeholder="Reply" aria-label="Reply" />
              <button>Send</button>
            </form>
          )}
        </div>
      ))}

      {page.removed.length > 0 && <h2>Removed members</h2>}
      {page.removed.map((m) => (
        <div className="row" key={m.id}>{m.name}<button className="text" onClick={() => act('unban', { user: m.id })}>Allow back</button></div>
      ))}
      {page.members.length > 0 && <h2>Members</h2>}
      {page.members.map((m) => (
        <div className="row" key={m.id}>
          {m.name}
          {page.mod && <button className="text" onClick={() => act('remove-member', { user: m.id })} data-confirm="Remove this member? They can’t rejoin unless you allow it.">Remove</button>}
        </div>
      ))}
    </>
  )
}