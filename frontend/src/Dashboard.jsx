import { useEffect, useState } from 'react'

const COLORS = { Photography: '#d99aa8', Books: '#a99bd1', 'Board games': '#e0b182', Art: '#d9a0c0', Nature: '#8fbc9f', Food: '#d8c27e' }
const CIRCLES = { Photography: 'Slow Shutter Circle', Books: 'Quiet Pages', 'Board games': 'Table for Six', Art: 'Sketch Together', Nature: 'Green Mornings', Food: 'Shared Plates' }
const SEED = [
  ['Photography', 'Sunday photo walk', 'Sun 7:00 AM', 'Cubbon Park main gate', 6, 'Asha'],
  ['Books', 'Silent reading hour', 'Sat 4:00 PM', 'A library café, Indiranagar', 8, 'Rahul'],
  ['Board games', 'Beginner game evening', 'Fri 6:00 PM', 'A game café, Koramangala', 6, 'Meera'],
  ['Art', 'Park sketch session', 'Sat 8:00 AM', 'Lalbagh west gate', 8, 'Irfan'],
  ['Nature', 'Lake walk', 'Sun 6:30 AM', 'Ulsoor Lake entrance', 10, 'Divya'],
  ['Food', 'Breakfast trail', 'Sun 8:00 AM', 'Basavanagudi', 6, 'Kiran'],
].map(([t, title, when, where, size, host], i) => ({ id: `s${i}`, t, title, when, where, size, host }))
const NAMES = ['Neha', 'Arjun', 'Sana', 'Vikram', 'Priya', 'Joel', 'Tara', 'Dev', 'Ravi', 'Zoya']
const EMPTY = { bio: '', color: '', joined: [], req: {}, mine: [], posts: [], mem: [], blocked: [], notes: [], unread: 0, found: false }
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

  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(data)) } catch { /* storage blocked */ } }, [key, data])
  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(''), 1800)
    return () => clearTimeout(timer)
  }, [toast])

  const update = (change) => setData((old) => { const next = structuredClone(old); change(next); return next })
  const note = (message, change) => {
    setToast(message)
    update((d) => { change?.(d); d.notes.unshift(message); d.unread += 1 })
  }
  const go = (name) => { setTab(name); window.scrollTo(0, 0); if (name === 'inbox') update((d) => { d.unread = 0 }) }
  const interests = [...new Set([...Object.keys(COLORS), ...tags])]
  const likes = (t) => !tags.length || tags.includes(t)
  const plans = [...data.mine, ...SEED]
  const flip = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])

  function submit(handler) {
    return (event) => {
      event.preventDefault()
      const form = event.currentTarget
      if (handler(Object.fromEntries(new FormData(form))) !== false) form.reset()
    }
  }

  function planCard(p) {
    const state = data.req[p.id]
    const show = p.own || state === 'approved' || state === 'done'
    return (
      <div className="card" key={p.id} style={{ '--c': COLORS[p.t] }}>
        <h3>{p.title}</h3>
        <p>{p.when}<br />{show ? p.where : 'Exact spot shown after approval'}</p>
        <small>{p.t} · up to {p.size} people · hosted by {p.own ? 'you' : p.host}</small>
        <div className="row">
          {p.own ? (
            <>
              {p.asks.map((name) => (
                <span className="row" key={name}>
                  <small>{name} wants to join</small>
                  <button className="go" onClick={() => update((d) => { const m = d.mine.find((x) => x.id === p.id); m.asks = m.asks.filter((n) => n !== name); m.going.push(name) })}>Approve</button>
                  <button onClick={() => update((d) => { const m = d.mine.find((x) => x.id === p.id); m.asks = m.asks.filter((n) => n !== name) })}>Decline</button>
                </span>
              ))}
              {p.going.length > 0 && <small>Going: {p.going.join(', ')}</small>}
              <button onClick={() => {
                const name = NAMES.find((n) => !p.asks.includes(n) && !p.going.includes(n))
                if (!name || p.asks.length + p.going.length >= p.size - 1) return setToast('This plan is full')
                return note(`${name} wants to join ${p.title}`, (d) => d.mine.find((x) => x.id === p.id).asks.push(name))
              }}>Demo: get a request</button>
              <button onClick={() => note('Plan cancelled', (d) => { d.mine = d.mine.filter((x) => x.id !== p.id) })}>Cancel plan</button>
            </>
          ) : (
            <>
              {!state && <button className="go" onClick={() => note(`Request sent for ${p.title}`, (d) => { d.req[p.id] = 'pending' })}>Request to join</button>}
              {state === 'pending' && <button onClick={() => note(`You’re in: ${p.title}`, (d) => { d.req[p.id] = 'approved' })}>Demo: host approves</button>}
              {state === 'approved' && <button className="go" onClick={() => { note(`New memory: ${p.title}`, (d) => { d.req[p.id] = 'done'; d.mem.unshift({ id: p.id, t: p.t, title: p.title, note: '' }) }); setTab('corner') }}>I attended</button>}
              {(state === 'pending' || state === 'approved') && <button onClick={() => update((d) => { delete d.req[p.id] })}>Leave</button>}
              {state === 'done' && <small>Attended</small>}
              <button onClick={() => { setToast(`${p.host} blocked`); update((d) => { d.blocked.push(p.host); delete d.req[p.id] }) }}>Report and block host</button>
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

  const visible = plans.filter((p) => !data.blocked.includes(p.host))
  const suggestion = visible.find((p) => !p.own && likes(p.t) && !data.req[p.id])

  return (
    <main style={data.color ? { '--acc': data.color, '--on': '#fff' } : undefined}>
      {error && <p className="error">{error}</p>}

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
        </>
      )}

      {tab === 'host' && (
        <>
          <h1>Host a plan</h1>
          <form onSubmit={submit((f) => {
            if (!f.title.trim() || !f.when.trim() || !f.where.trim()) return false
            note(`Published ${f.title}`, (d) => d.mine.unshift({ ...f, size: Number(f.size), id: `u${Date.now()}`, own: true, asks: [], going: [] }))
            setFilter('All'); setTab('plans'); return true
          })}>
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
          {data.notes.length ? data.notes.map((n, i) => <div className="card" key={`${data.notes.length - i}`}>{n}</div>) : <p>Join or host a plan and updates show up here.</p>}
          {data.blocked.length > 0 && <h2>Blocked</h2>}
          {data.blocked.map((h) => <div className="row" key={h}>{h}<button onClick={() => update((d) => { d.blocked = d.blocked.filter((x) => x !== h) })}>Unblock</button></div>)}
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
        {TABS.map(([id, label]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => go(id)}>{label}{id === 'inbox' && data.unread ? ` (${data.unread})` : ''}</button>)}
        {themeButton}
        <button onClick={onLogout}>Log out</button>
      </nav>
    </main>
  )
}