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
    <main className="onboard">
      <p className="step">Step {step + 2} of 4</p>
      {error && <p className="error" role="alert">{error}</p>}
      {step === 0 && (
        <>
          <h1>You decide who finds you</h1>
          <ul className="card">
            <li><b>Your corner is hidden</b> until you turn on discovery.</li>
            <li><b>Discovery shows</b> your name, picture, interests and anything you mark Public.</li>
            <li><b>Thoughts and memories</b> each have their own visibility.</li>
            <li><b>Meeting spots</b> are shown only to the host and approved people.</li>
          </ul>
          <label className="row card">
            <input type="checkbox" checked={found} style={{ width: 'auto' }}
              onChange={(e) => { const value = e.target.checked; run(async () => { await call('/corner/found', { value }, csrf); setFound(value) }) }} />
            Let people find me by shared interests
          </label>
          <small>Off by default. Change it any time from your corner.</small>
          <button className="go" onClick={() => setStep(1)}>Continue</button>
        </>
      )}
      {step === 1 && (
        <>
          <h1>Find your people</h1>
          <p>Join a community or say hello. Both are optional.</p>
          <h2>Communities</h2>
          {circles.map((c) => (
            <div className="card suggest" key={c.id}>
              <span><b>{c.name}</b><br /><small>{c.match.length ? `Matches ${c.match.join(', ')}` : c.about}</small></span>
              <button disabled={c.joined} onClick={() => run(async () => { await call(`/communities/${c.id}/join`, {}, csrf); setCircles((list) => list.map((x) => (x.id === c.id ? { ...x, joined: true } : x))) })}>{c.joined ? 'Joined' : 'Join'}</button>
            </div>
          ))}
          <h2>People</h2>
          {!people.length && <p>No one with your interests is discoverable yet. Check the People tab again later.</p>}
          {people.map((p) => (
            <div className="card suggest" key={p.id}>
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
          <p>Pick one to start with.</p>
          {[['corner', 'Set up my corner', 'Add a picture, a line about you and a first thought.'],
            ['plans', 'See upcoming outings', 'Find something to join.'],
            ['host', 'Host an outing', 'Start a small plan of your own.']].map(([tab, title, hint]) => (
            <button key={tab} className="card choice" onClick={() => onDone(tab)}><b>{title}</b><small>{hint}</small></button>
          ))}
        </>
      )}
      <div className="row between">
        {step > 0 ? <button className="text" onClick={() => setStep(step - 1)}>← Back</button> : <span />}
        <button className="text" onClick={() => onDone('home')}>{step < 2 ? 'Skip setup' : 'Take me home'}</button>
      </div>
    </main>
  )
}