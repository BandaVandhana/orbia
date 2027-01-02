import { useEffect, useState } from 'react'
import Chat from './Chat.jsx'
import NavBar from './NavBar.jsx'
import { Empty, Loading } from './States.jsx'
import Notifications from './Notifications.jsx'
import OutingInfo from './OutingInfo.jsx'
import MapPicker from './MapPicker.jsx'
import { COORDS, PLACES } from './places.js'
import { at, showWhen } from './time.js'
import Communities from './Communities.jsx'
import Corner from './Corner.jsx'
import People from './People.jsx'
import { call } from './social.js'
import PlanMap, { AREAS } from './PlanMap.jsx'

const COLORS = { Photography: '#d99aa8', Books: '#a99bd1', 'Board games': '#e0b182', Art: '#d9a0c0', Nature: '#8fbc9f', Food: '#d8c27e', Music: '#9fb4d9', Fitness: '#d9b09a', Volunteering: '#a6c9a0', Learning: '#b9b0d6' }
const CIRCLES = { Photography: 'Slow Shutter Circle', Books: 'Quiet Pages', 'Board games': 'Table for Six', Art: 'Sketch Together', Nature: 'Green Mornings', Food: 'Shared Plates' }
const EMPTY = { bio: '', color: '', joined: [], posts: [], mem: [], found: false }

export default function Dashboard({ session, tags, onTags, onLogout, themeButton, error, start = 'home' }) {
  const [data, setData] = useState(EMPTY)
  const [style, setStyle] = useState({ layout: 'stack', theme: 'sage', dates: {} })
  const [person, setPerson] = useState(null)
  const [extras, setExtras] = useState({})
  const [pin, setPin] = useState(null)
  const [venue, setVenue] = useState({ area: 'Central Bengaluru', where: '' })

  const loadExtras = () => call('/outings').then((r) => setExtras(r.extras)).catch(() => {})
  async function outingAct(id, action, body) {
    try {
      setExtras((await call(`/outings/${id}/${action}`, body, session.csrf)).extras)
      await api('/plans')
      setToast('Done')
    } catch (e) { setToast(e.message) }
  }
  const [publishing, setPublishing] = useState(false)
  async function host(event) {
    event.preventDefault()
    if (publishing) return
    setPublishing(true)
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const result = await call('/plans', fields, session.csrf)
      const mine = result.plans.find((p) => p.own && p.title === fields.title.trim())
      await call(`/outings/${mine.id}/details`, fields, session.csrf)
      await api('/plans'); await loadExtras()
      setPin(null); setVenue({ area: 'Central Bengaluru', where: '' })
      setToast('Plan published'); setFilter('All'); setTab('plans')
    } catch (e) { setToast(e.message) } finally { setPublishing(false) }
  }
  const [notices, setNotices] = useState([])
  const [messages, setMessages] = useState(0)

  useEffect(() => {
    const load = () => call('/inbox').then((r) => { setNotices(r.notices); setMessages(r.messages) }).catch(() => {})
    load()
    const timer = setInterval(load, 8000)
    return () => clearInterval(timer)
  }, [])

  async function restyle(body) {
    try { const r = await call('/style', body, session.csrf); setStyle({ ...r, v: Date.now() }) } catch (e) { setToast(e.message) }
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
  const [tab, setTab] = useState(start)
  useEffect(() => { call('/style').then((r) => setStyle({ ...r, v: Date.now() })).catch((e) => setToast(e.message)) }, [tab])

  // Your chosen theme colours the whole app, not just the Corner.
  useEffect(() => {
    document.documentElement.dataset.look = style.theme
    return () => { delete document.documentElement.dataset.look }
  }, [style.theme])
  const [filter, setFilter] = useState('All')
  const [area, setArea] = useState('All areas')
  const [soon, setSoon] = useState(false)
  const [query, setQuery] = useState('')
  const [spot, setSpot] = useState('')
  const [open, setOpen] = useState(false)
  const [free, setFree] = useState(false)
  const [toast, setToast] = useState('')

  const [server, setServer] = useState({ plans: [], blocked: [] })
  const [loaded, setLoaded] = useState(false)
  const [problem, setProblem] = useState('')

  async function api(path, body) {
    try {
      const response = await fetch(`/api${path}`, body === undefined
        ? { credentials: 'same-origin' }
        : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, csrf: session.csrf }) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Something went wrong. Refresh and try again.')
      if (path.startsWith('/corner')) setData(result)
      else { setServer(result); setLoaded(true) }
      setProblem('')
      return true
    } catch (e) {
      if (body === undefined) setProblem(e.message)
      else setToast(e.message)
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
    const timer = setTimeout(() => setToast(''), Math.max(2500, toast.length * 70))
    return () => clearTimeout(timer)
  }, [toast])

  const save = async (action, body, message) => {
    const ok = await api(`/corner/${action}`, body)
    if (ok && message) setToast(message)
    return ok
  }
  const go = (name) => { setTab(name); window.scrollTo(0, 0); api('/plans'); loadExtras() }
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

  async function addPhoto(id, input) {
    const files = [...input.files]
    input.value = ''
    for (const file of files) {
      if (file.size > 5_000_000) { setProblem(`${file.name} is over 5 MB.`); continue }
      const image = await new Promise((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.readAsDataURL(file)
      })
      if (!(await save('photo', { id, image }, 'Photo added'))) break
    }
  }

  function planCard(p) {
    const state = p.status
    return (
      <div className="card" key={p.id} style={{ '--c': COLORS[p.t] }}>
        <h3>{p.title}</h3>
        <OutingInfo plan={p} info={extras[p.id]} onAct={outingAct} onVisit={(id) => { setPerson(id); setTab('people'); window.scrollTo(0, 0) }} />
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
              <input name="title" defaultValue={p.title} maxLength={80} aria-label="New title" />
              <select name="size" defaultValue={p.size} aria-label="Group size"><option>4</option><option>6</option><option>10</option></select>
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
                  <small>{r.name} wants to join{r.common.length > 0 && ` · also likes ${r.common.join(', ')}`}{r.been > 0 && ` · attended ${r.been} ${r.been === 1 ? 'outing' : 'outings'}`}</small>
                  <button className="go" onClick={() => act(`/joins/${r.id}/approve`, `${r.name} approved`)}>Approve</button>
                  <button data-confirm={`Decline ${r.name}’s request?`} onClick={() => act(`/joins/${r.id}/decline`, `${r.name} declined`)}>Decline</button>
                </span>
              ) : <small key={r.id}>{r.name} is going</small>))}
              {!extras[p.id]?.weekly && <button onClick={() => act(`/plans/${p.id}/repeat`, 'Added for next week')}>Repeat next week</button>}
            </>
          ) : (
            <>
              {!state && (extras[p.id]?.started || extras[p.id]?.spots === 0
                ? <small>{extras[p.id].started ? 'Already started' : 'Full'}</small>
                : <button className="go" onClick={() => act(`/plans/${p.id}/join`, 'Request sent')}>Request to join</button>)}
              {state === 'pending' && <small>Waiting for the host</small>}
              {state === 'approved' && (extras[p.id]?.started
                ? <button className="go" onClick={() => attended(p)}>I attended</button>
                : <small>You’re in</small>)}
              {state === 'attended' && <small>Attended</small>}
              <button onClick={() => act(`/plans/${p.id}/report`, `${p.host} reported and blocked`)} data-confirm="Report and block this host?">Report and block host</button>
            </>
          )}
        </div>
        {(p.own || state === 'approved' || state === 'attended') && <Chat planId={p.id} csrf={session.csrf} />}
      </div>
    )
  }

  const shown = server.plans.filter((p) => {
    const ahead = at(p.when) - Date.now()
    const info = extras[p.id]
    return (filter === 'All' || p.t === filter)
      && (p.own || p.status || !(ahead <= 0))
      && `${p.title} ${p.t} ${p.area} ${p.host} ${info?.about || ''}`.toLowerCase().includes(query.trim().toLowerCase())
      && (!open || info?.spots > 0)
      && (!free || info?.cost === 'Free' || info?.cost === '')
      && (area === 'All areas' || p.area === area)
      && (!soon || (ahead > 0 && ahead < 7 * 86400000))
  })

  useEffect(() => { loadExtras() }, [server])

  // Recommendations: shared interests first, then areas you already go to, then timing.
  const myAreas = server.plans.filter((p) => p.own || p.status).map((p) => p.area)
  const picks = server.plans
    .filter((p) => !p.own && !p.status && at(p.when) > Date.now())
    .map((p) => {
      const why = []
      if (tags.includes(p.t)) why.push(`you like ${p.t}`)
      if (data.joined.includes(p.t) || data.joined.includes(CIRCLES[p.t])) why.push('it’s from your community')
      if (server.plans.some((x) => x.status === 'attended' && x.t === p.t)) why.push(`you’ve been to ${p.t} outings`)
      if (p.area && myAreas.includes(p.area)) why.push(`you go to ${p.area}`)
      return { p, why, score: why.length * 2 + (at(p.when) - Date.now() < 7 * 86400000 ? 1 : 0) }
    })
    .filter((x) => x.why.length)
    .sort((x, y) => y.score - x.score)
    .slice(0, 3)

  const pinFor = (name) => (COORDS[name] ? { lat: COORDS[name][0], lng: COORDS[name][1] } : null)
  const hostAt = (area, where) => { setVenue({ area, where }); setPin(pinFor(where)); setTab('host'); window.scrollTo(0, 0) }
  const suits = (ideas) => tags.filter((t) => ideas.toLowerCase().includes(t.toLowerCase()))
  const words = spot.trim().toLowerCase()
  const venues = Object.entries(PLACES).flatMap(([area, list]) => list
    .filter(([name, ideas]) => COORDS[name] && `${area} ${name} ${ideas}`.toLowerCase().includes(words))
    .map(([name]) => ({ area, name, point: COORDS[name] })))

  const chips = (
    <>
      <div className="row">
        {interests.map((t) => <button key={t} className={tags.includes(t) ? 'chip selected' : 'chip'} aria-pressed={tags.includes(t)} onClick={() => onTags(flip(tags, t))}>{t}</button>)}
      </div>
      <form className="row" onSubmit={submit(({ own }) => { const t = own.trim(); if (!t) return false; if (!interests.some((x) => x.toLowerCase() === t.toLowerCase())) onTags([...tags, t]); return true })}>
        <input name="own" maxLength={30} placeholder="Type your own interest" aria-label="Your own interest" />
        <button>Add</button>
      </form>
    </>
  )

  const visible = server.plans
  const activity = visible.flatMap((p) => {
    if (p.own) return p.requests.filter((r) => r.status === 'pending').map((r) => `${r.name} wants to join ${p.title}`)
    if (p.status === 'pending') return [`Waiting for the host: ${p.title}`]
    if (p.status === 'approved') return [`You’re in: ${p.title}`, ...p.updates.map((u) => `${p.title}: ${u}`)]
    return []
  })

  return (
    <main>
      {(error || problem) && <p className="error" role="alert">{error || problem}</p>}

      {tab === 'home' && (
        <>
          <h1>Hi, {session.name}</h1>
          {picks.length > 0 && <h2>Picked for you</h2>}
          {picks.map(({ p, why }) => <div key={p.id}><small>Because {why.join(' and ')}</small>{planCard(p)}</div>)}
          <h2>Places to explore</h2>
          <input value={spot} onChange={(e) => setSpot(e.target.value)} placeholder="Search places or activities" aria-label="Search places" />
          <PlanMap plans={[]} venues={venues} onVenue={hostAt} />
          {Object.entries(PLACES).map(([area, all]) => [area, all.filter((x) => `${area} ${x.join(' ')}`.toLowerCase().includes(spot.trim().toLowerCase()))]).filter(([, list]) => list.length).sort(([, a], [, b]) => b.filter((x) => suits(x[1]).length).length - a.filter((x) => suits(x[1]).length).length).map(([area, list]) => (
            <details className="card" key={area}>
              <summary>{area}</summary>
              {list.map(([name, ideas]) => (
                <div className="row" key={name}>
                  <span><b>{name}</b><br /><small>{ideas}</small><br />
                    {suits(ideas).length > 0 && <><small><b>Suggested because you like {suits(ideas).join(' and ')}</b></small><br /></>}
                    <small><a href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(`${name}, Bengaluru`)}`} target="_blank" rel="noreferrer">View on map</a>
                      {' · '}{server.plans.filter((p) => p.where === name && at(p.when) > Date.now()).length} upcoming plans of yours here</small></span>
                  <button onClick={() => { hostAt(area, name) }}>Host here</button>
                </div>
              ))}
            </details>
          ))}
          {spot.trim() && !Object.entries(PLACES).some(([a, all]) => all.some((x) => `${a} ${x.join(' ')}`.toLowerCase().includes(spot.trim().toLowerCase()))) && <Empty action="Clear search" onAction={() => setSpot('')}>No places match “{spot.trim()}”.</Empty>}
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
          <div className="row scroller">{['All', ...interests].map((t) => <button key={t} className={filter === t ? 'chip selected' : 'chip'} aria-pressed={filter === t} onClick={() => setFilter(t)}>{t}</button>)}</div>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search plans" aria-label="Search plans" />
          <details className="filters">
          <summary>Filters{[area !== 'All areas', soon, open, free].some(Boolean) && ' · on'}</summary>
          <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area">{['All areas', ...AREAS].map((a) => <option key={a}>{a}</option>)}</select>
          <div className="row"><button className={soon ? 'chip selected' : 'chip'} aria-pressed={soon} onClick={() => setSoon(!soon)}>Next 7 days</button>
            <button className={open ? 'chip selected' : 'chip'} aria-pressed={open} onClick={() => setOpen(!open)}>Has spots</button>
            <button className={free ? 'chip selected' : 'chip'} aria-pressed={free} onClick={() => setFree(!free)}>Free</button>
            {area !== 'All areas' && <button className="chip" onClick={() => setArea('All areas')}>Show all areas</button>}
          </div>
          </details>
          <PlanMap plans={shown} onPick={setArea} />
          {shown.map(planCard)}
          {!loaded && <Loading label="Loading plans" />}
          {loaded && !shown.length && <Empty action="Host a plan" onAction={() => go('host')}>No plans match. Change the filters or start one.</Empty>}
        </>
      )}

      {tab === 'host' && (
        <>
          <h1>Host a plan</h1>
          <form onSubmit={host}>
            <input name="title" placeholder="Title" aria-label="Title" required />
            <select name="t" aria-label="Interest">{interests.map((t) => <option key={t}>{t}</option>)}</select>
            <label>Day and time (India time)<input name="when" type="datetime-local" required /></label>
            <select name="area" aria-label="Area" value={venue.area} onChange={(e) => setVenue({ area: e.target.value, where: '' })}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
            <input name="where" value={venue.where} onChange={(e) => { setVenue({ ...venue, where: e.target.value }); if (pinFor(e.target.value)) setPin(pinFor(e.target.value)) }} list="venues" placeholder="Public meeting place" aria-label="Meeting place" required />
            <datalist id="venues">{(PLACES[venue.area] || []).map(([name]) => <option key={name} value={name} />)}</datalist>
            <p>No home addresses. Optional: tap the map to mark the exact spot. Only you and approved people see it.</p>
            <MapPicker pin={pin} onPick={setPin} />
            {pin && <button type="button" onClick={() => setPin(null)}>Remove pin</button>}
            <input type="hidden" name="lat" value={pin?.lat || ''} />
            <input type="hidden" name="lng" value={pin?.lng || ''} />
            <textarea name="about" maxLength={600} placeholder="What will you do, and who might enjoy it?" aria-label="Description" />
            <input name="cost" maxLength={40} placeholder="Cost (leave blank if free)" aria-label="Cost" />
            <input name="access" maxLength={200} placeholder="Accessibility or what to bring" aria-label="Accessibility" />
            <label className="row"><input type="checkbox" name="weekly" style={{ width: 'auto' }} /> Repeat every week</label>
            <select name="size" aria-label="Group size" defaultValue="6"><option>4</option><option>6</option><option>10</option></select>
            <button className="go" disabled={publishing}>{publishing ? 'Publishing…' : 'Publish plan'}</button>
          </form>
        </>
      )}

      {tab === 'inbox' && (
        <>
          <h1>Activity</h1>
          <Notifications
            notices={notices} onOpen={go}
            onRead={async () => { try { setNotices((await call('/inbox/read', {}, session.csrf)).notices) } catch (e) { setToast(e.message) } }}
            onClear={async () => { try { await call('/notices/clear', {}, session.csrf); setNotices([]) } catch (e) { setToast(e.message) } }}
          />
          <h2>Your plans right now</h2>
          {activity.length ? activity.map((n, i) => <div className="card" key={i}>{n}</div>) : <p>Join or host a plan and updates show up here.</p>}
          {server.blocked.length > 0 && <h2>Blocked</h2>}
          {server.blocked.map((b) => <div className="row" key={b.id}>{b.name}<button onClick={() => act(`/unblock/${b.id}`, `${b.name} unblocked`)}>Unblock</button></div>)}
        </>
      )}

      {tab === 'corner' && (
        <Corner
          session={session} data={data} style={style} chips={chips} save={save} restyle={restyle}
          pickImage={pickImage} addPhoto={addPhoto} csrf={session.csrf} setStyle={setStyle} toast={setToast}
          reload={() => api('/corner')}
          onPreview={() => { setPerson(style.id); setTab('people'); window.scrollTo(0, 0) }}
        />
      )}

      {tab === 'groups' && <Communities csrf={session.csrf} />}

      {tab === 'people' && <People csrf={session.csrf} openId={person} onOpen={setPerson} />}

      {toast && <div className="toast" role="status">{toast}</div>}
      <NavBar tab={tab} go={go} unread={notices.filter((n) => n.unread).length} messages={messages} themeButton={themeButton} csrf={session.csrf} onLogout={onLogout} />
    </main>
  )
}