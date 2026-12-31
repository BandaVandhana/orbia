import { useState } from 'react'
import { call } from './social.js'

export default function Settings({ csrf, onLogout }) {
  const [status, setStatus] = useState('')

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
    <button onClick={onLogout}>Log out</button>
    </>
  )
}