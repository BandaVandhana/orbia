import { useEffect, useState } from 'react'
import Chat from './Chat.jsx'
import People from './People.jsx'
import { call } from './social.js'
import PlanMap, { AREAS } from './PlanMap.jsx'

const showWhen = (value) => (/^\d{4}-/.test(value) ? new Date(value).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : value)

const COLORS = { Photography: '#d99aa8', Books: '#a99bd1', 'Board games': '#e0b182', Art: '#d9a0c0', Nature: '#8fbc9f', Food: '#d8c27e' }
const CIRCLES = { Photography: 'Slow Shutter Circle', Books: 'Quiet Pages', 'Board games': 'Table for Six', Art: 'Sketch Together', Nature: 'Green Mornings', Food: 'Shared Plates' }
const EMPTY = { bio: '', color: '', joined: [], posts: [], mem: [], found: false }
const TABS = [['home', 'Discover'], ['plans', 'Plans'], ['host', 'Host'], ['people', 'People'], ['inbox', 'Activity'], ['corner', 'Corner']]

export default function Dashboard({ session, tags, onTags, onLogout, themeButton, error }) {
  const [data, setData] = useState(EMPTY)
  const [style, setStyle] = useState({ layout: 'stack', theme: 'sage', dates: {} })
  const [person, setPerson] = useState(null)
  const [notices, setNotices] = useState([])

  useEffect(() => {
    const load = () => call('/notices').then((r) => setNotices(r.notices)).catch(() => {})
    load()
    const timer = setInterval(load, 8000)
    return () => clearInterval(timer)
  }, [])

  async function restyle(body) {
    try { setStyle(await call('/style', body, session.csrf)) } catch (e) { setToast(e.message) }
  }

  function pickImage(kind, input) {
    const file = input.files[0]
    input.value = ''
    if (!file) return
    if (file.size > 5_000_000) { setToast('Use a photo under 5 MB.'); return }
    const reader = new FileReader()
    reader.onload = () => restyle({ kind, image: reader.result })
    reader.readAsDataURL(file)
  }
  const [tab, setTab] = useState('home')
  useEffect(() => { if (tab === 'corner') call('/style').then(setStyle).catch((e) => setToast(e.message)) }, [tab])
  const [filter, setFilter] = useState('All')
  const [area, setArea] = useState('All areas')
  const [soon, setSoon] = useState(false)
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
      if (path.startsWith('/corner')) setData(result)
      else setServer(result)
      setProblem('')
      return true
    } catch (e) {
      setProblem(e.message)
      return false
    }
  }

  // Refresh so requests and approvals from other people show up.
  useEffect(() => {
    api('/corner')
    api('/plans')
    const timer = setInterval(() => api('/plans'), 8000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(''), 1800)
    return () => clearTimeout(timer)
  }, [toast])

  const save = async (action, body, message) => {
    const ok = await api(`/corner/${action}`, body)
    if (ok && message) setToast(message)
    return ok
  }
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

  async function attended(p) {
    if (!(await api(`/plans/${p.id}/attended`, {}))) return
    await api('/corner')
    setToast(`New memory: ${p.title}`)
    setTab('corner')
  }

  function addPhoto(id, input) {
    const file = input.files[0]
    input.value = ''
    if (!file) return
    if (file.size > 5_000_000) { setProblem('That photo is too large (5 MB max).'); return }
    const reader = new FileReader()
    reader.onload = () => save('photo', { id, image: reader.result }, 'Photo added')
    reader.readAsDataURL(file)
  }

  function planCard(p) {
    const state = p.status
    return (
      <div className="card" key={p.id} style={{ '--c': COLORS[p.t] }}>
        <h3>{p.title}</h3>
        <p>{showWhen(p.when)}{p.area ? ` · ${p.area}` : ''}<br />{p.where || 'Exact spot shown after approval'}</p>
        <small>{p.t} · up to {p.size} people · hosted by {p.own ? 'you' : p.host}</small>
        {(p.updates || []).map((text, i) => <p key={i}><b>Update:</b> {text}</p>)}
        {p.own && (
          <details>
            <summary>Change time or place</summary>
            <form onSubmit={async (e) => {
              e.preventDefault()
              if (await api(`/plans/${p.id}/edit`, Object.fromEntries(new FormData(e.currentTarget)))) setToast('Plan updated')
            }}>
              <input name="when" type="datetime-local" defaultValue={p.when} aria-label="New day and time" />
              <input name="where" defaultValue={p.where} maxLength={120} aria-label="New meeting place" />
              <button>Save changes</button>
            </form>
          </details>
        )}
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
              <button onClick={() => act(`/plans/${p.id}/repeat`, 'Added for next week')}>Repeat next week</button>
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
        {(p.own || state === 'approved' || state === 'attended') && <Chat planId={p.id} csrf={session.csrf} />}
      </div>
    )
  }

  const shown = server.plans.filter((p) => {
    const ahead = new Date(p.when) - Date.now()
    return (filter === 'All' || p.t === filter)
      && (area === 'All areas' || p.area === area)
      && (!soon || (ahead > 0 && ahead < 7 * 86400000))
  })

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
    if (p.status === 'approved') return [`You’re in: ${p.title}`, ...p.updates.map((u) => `${p.title}: ${u}`)]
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
                <div className="row"><button className={joined ? '' : 'go'} onClick={() => save('community', { text: name })}>{joined ? 'Joined ✓' : 'Join'}</button></div>
              </div>
            )
          })}
        </>
      )}

      {tab === 'plans' && (
        <>
          <h1>Plans</h1>
          <div className="row">{['All', ...interests].map((t) => <button key={t} className={filter === t ? 'chip selected' : 'chip'} onClick={() => setFilter(t)}>{t}</button>)}</div>
          <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area">{['All areas', ...AREAS].map((a) => <option key={a}>{a}</option>)}</select>
          <div className="row"><button className={soon ? 'chip selected' : 'chip'} aria-pressed={soon} onClick={() => setSoon(!soon)}>Next 7 days</button></div>
          <PlanMap plans={shown} onPick={setArea} />
          {shown.map(planCard)}
          {!shown.length && <p>No plans match. Change the filters or host one.</p>}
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
            <input name="when" type="datetime-local" aria-label="Day and time" required />
            <select name="area" aria-label="Area">{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
            <input name="where" placeholder="Public meeting place (no home addresses)" aria-label="Meeting place" required />
            <select name="size" aria-label="Group size" defaultValue="6"><option>4</option><option>6</option><option>10</option></select>
            <button className="go">Publish plan</button>
          </form>
        </>
      )}

      {tab === 'inbox' && (
        <>
          <h1>Activity</h1>
          {notices.map((n) => <div className="card" key={`n${n.id}`}>{n.text}</div>)}
          {notices.length > 0 && <button onClick={async () => { try { setNotices((await call('/notices/clear', {}, session.csrf)).notices) } catch (e) { setToast(e.message) } }}>Clear notifications</button>}
          {activity.length ? activity.map((n, i) => <div className="card" key={i}>{n}</div>) : !notices.length && <p>Join or host a plan and updates show up here.</p>}
          {server.blocked.length > 0 && <h2>Blocked</h2>}
          {server.blocked.map((b) => <div className="row" key={b.id}>{b.name}<button onClick={() => act(`/unblock/${b.id}`, `${b.name} unblocked`)}>Unblock</button></div>)}
        </>
      )}

      {tab === 'corner' && (
        <>
          <div className={`cover theme-${style.theme}`}>
            {style.cover && <img className="banner" src={`/api/people/${style.id}/cover?v=${Date.now()}`} alt="Your cover" />}
            {style.avatar && <img className="avatar" src={`/api/people/${style.id}/avatar?v=${Date.now()}`} alt="You" />}
            <h1>{session.name}</h1><p>{data.bio || 'Add a line about you.'}</p>
          </div>
          <div className="row">
            {[['avatar', 'Profile picture'], ['cover', 'Cover image']].map(([kind, label]) => (
              <span key={kind}>
                <label>{label}<input type="file" accept="image/*" onChange={(e) => pickImage(kind, e.target)} /></label>
                {style[kind] && <button className="text" onClick={() => restyle({ kind, image: '' })}>Remove</button>}
              </span>
            ))}
          </div>
          <label>Layout<select value={style.layout} onChange={(e) => restyle({ layout: e.target.value })}>{['stack', 'grid', 'journal'].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Theme<select value={style.theme} onChange={(e) => restyle({ theme: e.target.value })}>{['sage', 'lavender', 'peach', 'sky'].map((x) => <option key={x}>{x}</option>)}</select></label>
          <button onClick={() => { setPerson(style.id); setTab('people'); window.scrollTo(0, 0) }}>View my corner, comments and reactions</button>
          <form className="row" onSubmit={(e) => { e.preventDefault(); save('bio', { text: e.currentTarget.bio.value }, 'Intro saved') }}>
            <input name="bio" defaultValue={data.bio} key={data.bio} placeholder="About you" aria-label="About you" />
            <button>Save intro</button>
          </form>
          <div className="row">
            <label className="row">Accent <input type="color" key={data.color} defaultValue={data.color || '#4a7262'} onBlur={(e) => save('color', { text: e.target.value }, 'Colour saved')} /></label>
            <button onClick={() => save('color', { text: '' })}>Default colour</button>
            <button onClick={() => save('found', { value: !data.found })}>Discoverable: {data.found ? 'on' : 'off'}</button>
          </div>
          <h2>Interests</h2>
          {chips}
          <h2>Thoughts</h2>
          <form onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; if (await save('thought', Object.fromEntries(new FormData(form)), 'Thought saved')) form.reset() }}>
            <textarea name="text" placeholder="Write something" aria-label="Thought" />
            <select name="vis" aria-label="Who can see this"><option>Only me</option><option>My communities</option><option>Public</option></select>
            <button className="go">Save thought</button>
          </form>
          <div className={`layout-${style.layout}`}><div className="posts">
          {data.posts.map((p) => <div className="card" key={p.id}><p>{p.text}</p><small>{p.vis}</small> <button onClick={() => save('delete-thought', { id: p.id })}>Delete</button></div>)}
          </div></div>
          <h2>Timeline</h2>
          <ul className="timeline">
            {data.mem.map((m) => <li key={m.id}><small>{style.dates[m.id] ? new Date(`${style.dates[m.id]}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Earlier'}</small><br />{m.title}</li>)}
          </ul>
          <h2>Memories</h2>
          {!data.mem.length && <p>Attend a plan and your first memory appears here.</p>}
          {data.mem.map((m) => (
            <form className="card" key={m.id} style={{ '--c': COLORS[m.t] }} onSubmit={(e) => { e.preventDefault(); save('memory', { id: m.id, text: e.currentTarget.note.value }, 'Memory saved') }}>
              <h3>{m.title}</h3>
              <div className="row">
                {(m.photos || []).map((photo) => (
                  <span key={photo}>
                    <img src={`/api/photos/${photo}`} alt={`From ${m.title}`} style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 12, display: 'block' }} />
                    <button type="button" className="text" onClick={() => save('delete-photo', { id: photo })}>Remove</button>
                  </span>
                ))}
              </div>
              <label>Add a photo<input type="file" accept="image/*" onChange={(e) => addPhoto(m.id, e.target)} /></label>
              <textarea name="note" defaultValue={m.note} placeholder="What do you want to remember?" aria-label={`Note for ${m.title}`} />
              <small>Only me</small><button>Save memory</button>
            </form>
          ))}
        </>
      )}

      {tab === 'people' && <People csrf={session.csrf} openId={person} onOpen={setPerson} />}

      {toast && <div className="toast" role="status">{toast}</div>}
      <nav>
        {TABS.map(([id, label]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => go(id)}>{label}{id === 'inbox' && activity.length + notices.length ? ` (${activity.length + notices.length})` : ''}</button>)}
        {themeButton}
        <button onClick={onLogout}>Log out</button>
      </nav>
    </main>
  )
}