import { useEffect, useState } from 'react'

const COLORS = { Photography: '#d99aa8', Books: '#a99bd1', 'Board games': '#e0b182', Art: '#d9a0c0', Nature: '#8fbc9f', Food: '#d8c27e' }
const CIRCLES = { Photography: 'Slow Shutter Circle', Books: 'Quiet Pages', 'Board games': 'Table for Six', Art: 'Sketch Together', Nature: 'Green Mornings', Food: 'Shared Plates' }
const EMPTY = { bio: '', color: '', joined: [], posts: [], mem: [], found: false }
const TABS = [['home', 'Discover'], ['plans', 'Plans'], ['host', 'Host'], ['inbox', 'Activity'], ['corner', 'Corner']]

function load(key) {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(key)) } } catch { return EMPTY }
}

export default function Dashboard({ session, tags, onTags, onLogout, themeButton, error }) {
  const key = `orbia2:${session.user}`
  const [data, setData] = useState(() => load(key))
  const [tab, setTab] = useState('home')
  const [filter, setFilter] = useState('All')
  const [toast, setToast] = useState('')

  const [server, setServer] = useState({ plans: [], blocked: [] })
  const [problem, setProblem] = useState('')

  async function api(path, body) {
    try {
      const response = await fetch(`/api${path}`, body === undefined
        ? { credentials: 'same-origin' }
        : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, csrf: session.csrf }) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Something went wrong. Refresh and try again.')
      setServer(result); setProblem('')
      return true
    } catch (e) {
      setProblem(e.message)
      return false
    }
  }

  // Refresh so requests and approvals from other people show up.
  useEffect(() => {
    api('/plans')
    const timer = setInterval(() => api('/plans'), 8000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(data)) } catch { /* storage blocked */ } }, [key, data])
  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(''), 1800)
    return () => clearTimeout(timer)
  }, [toast])

  const update = (change) => setData((old) => { const next = structuredClone(old); change(next); return next })
  const go = (name) => { setTab(name); window.scrollTo(0, 0); api('/plans') }
  const act = async (path, message) => { if (await api(path, {})) setToast(message) }
  const interests = [...new Set([...Object.keys(COLORS), ...tags])]
  const likes = (t) => !tags.length || tags.includes(t)
  const flip = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])

  function submit(handler) {
    return (event) => {
      event.preventDefault()
      const form = event.currentTarget
      if (handler(Object.fromEntries(new FormData(form))) !== false) form.reset()
    }
  }

  function attended(p) {
    act(`/plans/${p.id}/attended`, `New memory: ${p.title}`)
    update((d) => { d.mem.unshift({ id: `p${p.id}`, t: p.t, title: p.title, note: '' }) })
    setTab('corner')
  }

  function planCard(p) {
    const state = p.status
    return (
      <div className="card" key={p.id} style={{ '--c': COLORS[p.t] }}>
        <h3>{p.title}</h3>
        <p>{p.when}<br />{p.where || 'Exact spot shown after approval'}</p>
        <small>{p.t} · up to {p.size} people · hosted by {p.own ? 'you' : p.host}</small>
        <div className="row">
          {p.own ? (
            <>
              {p.requests.map((r) => (r.status === 'pending' ? (
                <span className="row" key={r.id}>
                  <small>{r.name} wants to join</small>
                  <button className="go" onClick={() => act(`/joins/${r.id}/approve`, `${r.name} approved`)}>Approve</button>
                  <button onClick={() => act(`/joins/${r.id}/decline`, `${r.name} declined`)}>Decline</button>
                </span>
              ) : <small key={r.id}>{r.name} is going</small>))}
              <button onClick={() => act(`/plans/${p.id}/cancel`, 'Plan cancelled')}>Cancel plan</button>
            </>
          ) : (
            <>
              {!state && <button className="go" onClick={() => act(`/plans/${p.id}/join`, 'Request sent')}>Request to join</button>}
              {state === 'pending' && <small>Waiting for the host</small>}
              {state === 'approved' && <button className="go" onClick={() => attended(p)}>I attended</button>}
              {(state === 'pending' || state === 'approved') && <button onClick={() => act(`/plans/${p.id}/leave`, 'You left the plan')}>Leave</button>}
              {state === 'attended' && <small>Attended</small>}
              <button onClick={() => act(`/plans/${p.id}/report`, `${p.host} reported and blocked`)}>Report and block host</button>
            </>
          )}
        </div>
      </div>
    )
  }

  const chips = (
    <>
      <div className="row">
        {interests.map((t) => <button key={t} className={tags.includes(t) ? 'chip selected' : 'chip'} onClick={() => onTags(flip(tags, t))}>{t}</button>)}
      </div>
      <form className="row" onSubmit={submit(({ own }) => { const t = own.trim(); if (!t) return false; if (!interests.some((x) => x.toLowerCase() === t.toLowerCase())) onTags([...tags, t]); return true })}>
        <input name="own" maxLength={30} placeholder="Type your own interest" aria-label="Your own interest" />
        <button>Add</button>
      </form>
    </>
  )

  const visible = server.plans
  const suggestion = visible.find((p) => !p.own && likes(p.t) && !p.status)
  const activity = visible.flatMap((p) => {
    if (p.own) return p.requests.filter((r) => r.status === 'pending').map((r) => `${r.name} wants to join ${p.title}`)
    if (p.status === 'pending') return [`Waiting for the host: ${p.title}`]
    if (p.status === 'approved') return [`You’re in: ${p.title}`]
    return []
  })

  return (
    <main style={data.color ? { '--acc': data.color, '--on': '#fff' } : undefined}>
      {(error || problem) && <p className="error">{error || problem}</p>}

      {tab === 'home' && (
        <>
          <h1>Hi, {session.name}</h1>
          {suggestion && <><h2>A plan you might like</h2>{planCard(suggestion)}</>}
          <h2>Communities for you</h2>
          {interests.filter(likes).map((t) => {
            const name = CIRCLES[t] || `${t} Circle`
            const joined = data.joined.includes(name)
            return (
              <div className="card" key={t} style={{ '--c': COLORS[t] }}>
                <h3>{name}</h3><small>{t} · open to everyone</small>
                <div className="row"><button className={joined ? '' : 'go'} onClick={() => update((d) => { d.joined = flip(d.joined, name) })}>{joined ? 'Joined ✓' : 'Join'}</button></div>
              </div>
            )
          })}
        </>
      )}

      {tab === 'plans' && (
        <>
          <h1>Plans</h1>
          <div className="row">{['All', ...interests].map((t) => <button key={t} className={filter === t ? 'chip selected' : 'chip'} onClick={() => setFilter(t)}>{t}</button>)}</div>
          {visible.filter((p) => filter === 'All' || p.t === filter).map(planCard)}
          {!visible.length && <p>No plans yet. Host the first one.</p>}
        </>
      )}

      {tab === 'host' && (
        <>
          <h1>Host a plan</h1>
          <form onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            if (await api('/plans', Object.fromEntries(new FormData(form)))) { setToast('Plan published'); setFilter('All'); setTab('plans') }
          }}>
            <input name="title" placeholder="Title" aria-label="Title" required />
            <select name="t" aria-label="Interest">{interests.map((t) => <option key={t}>{t}</option>)}</select>
            <input name="when" placeholder="Day and time" aria-label="Day and time" required />
            <input name="where" placeholder="Public meeting place (no home addresses)" aria-label="Meeting place" required />
            <select name="size" aria-label="Group size" defaultValue="6"><option>4</option><option>6</option><option>10</option></select>
            <button className="go">Publish plan</button>
          </form>
        </>
      )}

      {tab === 'inbox' && (
        <>
          <h1>Activity</h1>
          {activity.length ? activity.map((n, i) => <div className="card" key={i}>{n}</div>) : <p>Join or host a plan and updates show up here.</p>}
          {server.blocked.length > 0 && <h2>Blocked</h2>}
          {server.blocked.map((b) => <div className="row" key={b.id}>{b.name}<button onClick={() => act(`/unblock/${b.id}`, `${b.name} unblocked`)}>Unblock</button></div>)}
        </>
      )}

      {tab === 'corner' && (
        <>
          <div className="cover"><h1>{session.name}</h1><p>{data.bio || 'Add a line about you.'}</p></div>
          <form className="row" onSubmit={submit(({ bio }) => { update((d) => { d.bio = bio }); setToast('Intro saved') })}>
            <input name="bio" defaultValue={data.bio} key={data.bio} placeholder="About you" aria-label="About you" />
            <button>Save intro</button>
          </form>
          <div className="row">
            <label className="row">Accent <input type="color" value={data.color || '#4a7262'} onChange={(e) => update((d) => { d.color = e.target.value })} /></label>
            <button onClick={() => update((d) => { d.color = '' })}>Default colour</button>
            <button onClick={() => update((d) => { d.found = !d.found })}>Discoverable: {data.found ? 'on' : 'off'}</button>
          </div>
          <h2>Interests</h2>
          {chips}
          <h2>Thoughts</h2>
          <form onSubmit={submit(({ text, vis }) => { if (!text.trim()) return false; update((d) => d.posts.unshift({ id: Date.now(), text, vis })); return true })}>
            <textarea name="text" placeholder="Write something" aria-label="Thought" />
            <select name="vis" aria-label="Who can see this"><option>Only me</option><option>My communities</option><option>Public</option></select>
            <button className="go">Save thought</button>
          </form>
          {data.posts.map((p, i) => <div className="card" key={p.id || i}><p>{p.text}</p><small>{p.vis}</small> <button onClick={() => update((d) => d.posts.splice(i, 1))}>Delete</button></div>)}
          <h2>Memories</h2>
          {!data.mem.length && <p>Attend a plan and your first memory appears here.</p>}
          {data.mem.map((m, i) => (
            <form className="card" key={m.id || m.title} style={{ '--c': COLORS[m.t] }} onSubmit={(e) => { e.preventDefault(); const text = e.currentTarget.note.value; update((d) => { d.mem[i].note = text }); setToast('Memory saved') }}>
              <h3>{m.title}</h3>
              <textarea name="note" defaultValue={m.note} placeholder="What do you want to remember?" aria-label={`Note for ${m.title}`} />
              <small>Only me</small><button>Save memory</button>
            </form>
          ))}
        </>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
      <nav>
        {TABS.map(([id, label]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => go(id)}>{label}{id === 'inbox' && activity.length ? ` (${activity.length})` : ''}</button>)}
        {themeButton}
        <button onClick={onLogout}>Log out</button>
      </nav>
    </main>
  )
}