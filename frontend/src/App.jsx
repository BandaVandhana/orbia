import { lazy, Suspense, useEffect, useState } from 'react'
import { toggleInterest } from './interests.js'
import { Loading } from './States.jsx'

const PRESETS = ['Photography', 'Books', 'Board games', 'Art', 'Nature', 'Food']

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Something went wrong.')
  return data
}

const Welcome = lazy(() => import('./Welcome.jsx'))
const Landing = lazy(() => import('./Landing.jsx'))
const Dashboard = lazy(() => import('./Dashboard.jsx'))

function App() {
  const [session, setSession] = useState(null)
  const [screen, setScreen] = useState('loading')
  const [selected, setSelected] = useState([])
  const [error, setError] = useState('')
  const [start, setStart] = useState('home')
  const [mode, setMode] = useState(() => localStorage.getItem('mode') || 'light')

  useEffect(() => {
    document.documentElement.dataset.theme = mode
    localStorage.setItem('mode', mode)
  }, [mode])

  const themeButton = <button type="button" className="theme-toggle" aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={mode === 'dark' ? 'Light mode' : 'Dark mode'} onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}>{mode === 'dark' ? '☀︎' : '☾'}</button>
  const floating = <div className="theme-float">{themeButton}</div>

  useEffect(() => {
    api('/me').then((data) => {
      setSession(data)
      setSelected(data.interests || [])
      setScreen(data.user ? 'home' : 'story')
    }).catch(() => {
      setError('Could not connect to the ORBIA server.')
      setScreen('story')
    })
  }, [])

  async function submitAuth(type, event) {
    event.preventDefault()
    setError('')
    const form = new FormData(event.currentTarget)
    const body = Object.fromEntries(form)
    try {
      const data = await api(`/${type}`, {
        method: 'POST',
        body: JSON.stringify({ ...body, csrf: session.csrf }),
      })
      setSession(data)
      setSelected(data.interests || [])
      setScreen(type === 'signup' ? 'interests' : 'home')
    } catch (e) {
      setError(e.message)
    }
  }

  async function saveInterests() {
    setError('')
    try {
      const data = await api('/interests', {
        method: 'POST',
        body: JSON.stringify({ names: selected, csrf: session.csrf }),
      })
      setSelected(data.names)
      setScreen('welcome')
    } catch (e) {
      setError(e.message)
    }
  }

  async function updateInterests(names) {
    setError('')
    try {
      const data = await api('/interests', { method: 'POST', body: JSON.stringify({ names, csrf: session.csrf }) })
      setSelected(data.names)
    } catch (e) {
      setError(e.message)
    }
  }

  async function logout() {
    const data = await api('/logout', { method: 'POST', body: JSON.stringify({ csrf: session.csrf }) })
    setSession(data)
    setSelected([])
    setStart('home')
    window.scrollTo(0, 0)
      setScreen('story')
  }

  if (screen === 'loading') {
    return <main className="auth" role="status"><p style={{ textAlign: 'center', marginTop: '30vh' }}>Opening ORBIA…</p></main>
  }

  if (screen === 'story') {
    return <>{floating}<Suspense fallback={<Loading />}><Landing error={error} onSignup={() => setScreen('signup')} onLogin={() => setScreen('login')} /></Suspense></>
  }

  if (screen === 'signup' || screen === 'login') {
    const signup = screen === 'signup'
    return (
      <main className="auth">
        {floating}
        <button className="text" onClick={() => setScreen('story')}>← Back</button>
        <h1>{signup ? 'Create your account' : 'Welcome back'}</h1>
        {signup && <p>Join ORBIA and find people around what you love.</p>}
        <form onSubmit={(event) => submitAuth(screen, event)}>
          <label>Username<input name="username" required maxLength={20} autoCapitalize="none" {...(signup && { minLength: 3, pattern: '[A-Za-z][A-Za-z0-9_]{2,19}', title: 'Start with a letter; letters, numbers and _ only' })} />
            {signup && <small>3–20 characters: letters, numbers and _, starting with a letter.</small>}</label>
          {signup && (
            <>
              <label>Name<input name="name" required /></label>
              <label>Date of birth<input name="dob" type="date" required /></label>
            </>
          )}
          <label>Password<input name="password" type="password" required {...(signup && { minLength: 8, maxLength: 64, pattern: '(?=.*[A-Za-z])(?=.*[0-9]).{8,64}', title: 'At least 8 characters with a letter and a number' })} />
            {signup && <small>At least 8 characters, with a letter and a number. Symbols are fine.</small>}</label>
          <button type="submit">{signup ? 'Create account' : 'Log in'}</button>
        </form>
        <button className="text" onClick={() => setScreen(signup ? 'login' : 'signup')}>
          {signup ? 'I already have an account' : 'Create an account'}
        </button>
        {error && <p className="error">{error}</p>}
      </main>
    )
  }

  if (screen === 'interests') {
    return (
      <main>
        {floating}
        <h1>What do you love?</h1>
        <p>Choose interests to shape your first discoveries.</p>
        <div className="chips">
          {[...new Set([...PRESETS, ...selected])].map((interest) => (
            <button
              key={interest}
              className={selected.includes(interest) ? 'chip selected' : 'chip'}
              onClick={() => setSelected((current) => toggleInterest(current, interest))}
            >
              {interest}
            </button>
          ))}
        </div>
        <form onSubmit={(event) => {
          event.preventDefault()
          const value = event.currentTarget.own.value.trim()
          if (value && !selected.some((item) => item.toLowerCase() === value.toLowerCase())) setSelected([...selected, value])
          event.currentTarget.reset()
        }}>
          <input name="own" maxLength={30} placeholder="Type your own, e.g. Pottery" aria-label="Your own interest" />
          <button>Add interest</button>
        </form>
        <div className="actions"><button className="go" onClick={saveInterests}>Continue</button></div>
        {error && <p className="error">{error}</p>}
      </main>
    )
  }

  if (screen === 'welcome') {
    return <Suspense fallback={<main><Loading /></main>}>{floating}<Welcome csrf={session.csrf} onDone={(tab) => { setStart(tab); setScreen('home') }} /></Suspense>
  }

  return (
    <Suspense fallback={<main><Loading /></main>}>
    <Dashboard
      start={start}
      key={session.user}
      session={session}
      tags={selected}
      onTags={updateInterests}
      onLogout={logout}
      themeButton={themeButton}
      error={error}
    />
    </Suspense>
  )
}

export default App