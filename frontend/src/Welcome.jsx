import { useEffect, useState } from 'react'
import { call } from './social.js'

export default function Welcome({ csrf, onDone }) {
  const [step, setStep] = useState(0)
  const [found, setFound] = useState(false)
  const [circles, setCircles] = useState([])
  const [people, setPeople] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (step !== 1) return
    call('/communities').then((d) => setCircles(d.list.slice(0, 3))).catch((e) => setError(e.message))
    call('/connections').then((d) => setPeople(d.people.filter((p) => p.canRequest && p.common.length).slice(0, 3))).catch((e) => setError(e.message))
  }, [step])

  async function run(task) {
    setError('')
    try { await task() } catch (e) { setError(e.message) }
  }

  return (
    <main>
      <p><small>Step {step + 2} of 4</small></p>
      {error && <p className="error">{error}</p>}
      {step === 0 && (
        <>
          <h1>You decide who finds you</h1>
          <p>Your corner is hidden from others until you turn on discovery. Thoughts and memories keep their own visibility settings. The exact meeting spot of an outing is shown only to the host and approved people.</p>
          <label className="row">
            <input type="checkbox" checked={found} style={{ width: 'auto' }}
              onChange={(e) => { const value = e.target.checked; run(async () => { await call('/corner/found', { value }, csrf); setFound(value) }) }} />
            Let people find me by shared interests
          </label>
          <button className="go" onClick={() => setStep(1)}>Continue</button>
        </>
      )}
      {step === 1 && (
        <>
          <h1>Find your people</h1>
          {circles.map((c) => (
            <div className="row" key={c.id}>
              <span><b>{c.name}</b><br /><small>{c.match.length ? `Matches ${c.match.join(', ')}` : c.about}</small></span>
              <button disabled={c.joined} onClick={() => run(async () => { await call(`/communities/${c.id}/join`, {}, csrf); setCircles((list) => list.map((x) => (x.id === c.id ? { ...x, joined: true } : x))) })}>{c.joined ? 'Joined' : 'Join'}</button>
            </div>
          ))}
          {people.map((p) => (
            <div className="row" key={p.id}>
              <span><b>{p.name}</b><br /><small>You both like {p.common.join(', ')}</small></span>
              <button disabled={p.sent} onClick={() => run(async () => { await call(`/connections/${p.id}/request`, {}, csrf); setPeople((list) => list.map((x) => (x.id === p.id ? { ...x, sent: true } : x))) })}>{p.sent ? 'Requested' : 'Connect'}</button>
            </div>
          ))}
          <button className="go" onClick={() => setStep(2)}>Continue</button>
        </>
      )}
      {step === 2 && (
        <>
          <h1>Your first step</h1>
          <button className="go" onClick={() => onDone('plans')}>See upcoming outings</button>
          <button onClick={() => onDone('host')}>Host an outing</button>
          <button onClick={() => onDone('corner')}>Set up my corner</button>
        </>
      )}
      {step < 2 && <button className="text" onClick={() => onDone('home')}>Skip</button>}
    </main>
  )
}