export function Loading({ label = 'Loading…' }) {
  return (
    <div role="status" aria-label={label}>
      {[0, 1, 2].map((i) => <div className="card skeleton" key={i} />)}
    </div>
  )
}

export function Empty({ children, action, onAction }) {
  return (
    <div className="empty">
      <p>{children}</p>
      {action && <button className="go" onClick={onAction}>{action}</button>}
    </div>
  )
}