import { useEffect, useState } from 'react'
import { call } from './social.js'

export default function Settings({ csrf, onLogout }) {
  const [status, setStatus] = useState('')
  const [prefs, setPrefs] = useState(null)
  const [sent, setSent] = useState('')
  const [mail, setMail] = useState(null)
  const [mailNote, setMailNote] = useState('')

  useEffect(() => { call('/email').then(setMail).catch(() => {}) }, [])

  async function saveEmail(address) {
    try {
      const next = await call('/email', { address }, csrf)
      setMail(next)
      setMailNote(next.address ? 'Check your inbox for the confirmation link.' : 'Email removed.')
    } catch (e) { setMailNote(e.message) }
  }

  useEffect(() => { call('/prefs').then((d) => setPrefs(d.prefs)).catch(() => {}) }, [])

  async function toggle(kind) {
    try { setPrefs((await call('/prefs', { ...prefs, [kind]: !prefs[kind] }, csrf)).prefs) } catch (e) { setSent(e.message) }
  }
  async function feedback(event) {
    event.preventDefault()
    const form = event.currentTarget
    try {
      await call('/feedback', Object.fromEntries(new FormData(form)), csrf)
      form.reset()
      setSent('Thanks, your feedback was sent.')
    } catch (e) { setSent(e.message) }
  }

  async function send(event, path, done) {
    event.preventDefault()
    const form = event.currentTarget
    try {
      await call(path, Object.fromEntries(new FormData(form)), csrf)
      form.reset()
      done()
    } catch (e) {
      setStatus(e.message)
    }
  }

  return (
    <>
    <details className="card">
      <summary>Account settings</summary>
      {status && <p role="status">{status}</p>}
      {mail?.available && <>
        <h3>Outing emails</h3>
        {mail.address && <p>{mail.address} · {mail.confirmed ? 'confirmed' : 'waiting for confirmation'} <button type="button" className="text" onClick={() => saveEmail('')}>Remove</button></p>}
        <form onSubmit={(e) => { e.preventDefault(); saveEmail(new FormData(e.currentTarget).get('address')) }}>
          <input name="address" type="email" required maxLength={120} placeholder="Email address" aria-label="Email address" />
          <button>Send confirmation</button>
        </form>
        {mailNote && <p role="status">{mailNote}</p>}
      </>}
      <h3>Change your name</h3>
      <form onSubmit={(e) => send(e, '/account/name', () => window.location.reload())}>
        <input name="name" required maxLength={60} placeholder="New name" aria-label="New name" autoComplete="name" />
        <button>Save name</button>
      </form>
      <h3>Change password</h3>
      <form onSubmit={(e) => send(e, '/account/password', () => setStatus('Password changed.'))}>
        <input name="password" type="password" required placeholder="Current password" aria-label="Current password" autoComplete="current-password" />
        <input name="new" type="password" required minLength={8} maxLength={64} placeholder="New password" aria-label="New password" autoComplete="new-password" />
        <button>Change password</button>
      </form>
      <h3>Delete account</h3>
      <p>This permanently removes your corner, memories, photos, messages and hosted plans. Cancel any upcoming plans first so people are told.</p>
      <form onSubmit={(e) => send(e, '/account/delete', () => window.location.reload())}>
        <input name="password" type="password" required placeholder="Your password" aria-label="Password to delete account" autoComplete="current-password" />
        <label className="row"><input type="checkbox" required style={{ width: 'auto' }} /> I understand this can’t be undone</label>
        <button data-confirm="Permanently delete your account? This can’t be undone.">Delete my account</button>
      </form>
    </details>
    {prefs && (
      <details className="card">
        <summary>Notifications</summary>
        <p><small>Outing approvals, changes and cancellations are always sent.</small></p>
        {Object.entries(prefs).map(([kind, on]) => (
          <label className="row" key={kind}><input type="checkbox" checked={on} onChange={() => toggle(kind)} style={{ width: 'auto' }} /> {kind}</label>
        ))}
      </details>
    )}
    <details className="card">
      <summary>Send feedback</summary>
      {sent && <p role="status">{sent}</p>}
      <form onSubmit={feedback}>
        <select name="rating" aria-label="Rating out of 5" defaultValue="" required><option value="" disabled>Rating</option>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select>
        <textarea name="text" maxLength={600} required placeholder="What worked, and what didn’t?" aria-label="Feedback" />
        <button>Send</button>
      </form>
    </details>
    <button onClick={onLogout}>Log out</button>
    </>
  )
}