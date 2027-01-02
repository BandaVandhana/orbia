export default function OutingInfo({ plan, info, onAct, onVisit }) {
  if (!info) return null
  const { host } = info
  const ask = (action) => (e) => {
    e.preventDefault()
    onAct(plan.id, action, Object.fromEntries(new FormData(e.currentTarget)))
  }
  return (
    <div>
      {info.about && <p>{info.about}</p>}
      {info.pin && <p><a href={`https://www.openstreetmap.org/?mlat=${info.pin[0]}&mlon=${info.pin[1]}#map=18/${info.pin[0]}/${info.pin[1]}`} target="_blank" rel="noreferrer">📍 Open the exact meeting spot</a></p>}
      <p><small>{[info.cost, plan.status !== 'attended' && `${info.spots} spots left`, info.weekly && 'Every week', info.access].filter(Boolean).join(' · ')}</small></p>
      {!plan.own && (
        <details>
          <summary>About the host, {host.name}</summary>
          <p>{host.bio || 'No public bio.'}<br /><small>{host.interests.join(' · ')} · {host.hosting} plans listed</small></p>
          {host.visitable && <button onClick={() => onVisit(host.id)}>Visit corner</button>}
        </details>
      )}
      {info.people.length > 0 && (
        <details>
          <summary>Who’s going ({info.people.length})</summary>
          {info.people.map((p) => (
            <div className="row" key={p.id}>
              {p.visitable ? <button className="text" onClick={() => onVisit(p.id)}>{p.name}</button> : <span>{p.name}</span>}
              {'present' in p && <small>{p.present ? 'Attended' : 'Didn’t make it'}</small>}
              {plan.own && !info.started && <button className="text" onClick={() => onAct(plan.id, 'remove', { user: p.id })} data-confirm="Remove this person? They can’t rejoin this plan.">Remove</button>}
              {plan.own && info.started && (
                <>
                  <button onClick={() => onAct(plan.id, 'attendance', { user: p.id, present: true })}>Came</button>
                  <button onClick={() => onAct(plan.id, 'attendance', { user: p.id, present: false })}>No-show</button>
                </>
              )}
            </div>
          ))}
        </details>
      )}
      {plan.own && info.started && (info.saved
        ? <small>Saved to your memories.</small>
        : <button className="go" onClick={() => onAct(plan.id, 'remember', {})}>Save as a memory</button>)}
      {plan.own && info.weekly && <button onClick={() => onAct(plan.id, 'stop-weekly', {})} data-confirm="Stop repeating this plan every week?">Stop weekly repeat</button>}
      {(plan.own ? !info.started : plan.status === 'pending' || plan.status === 'approved') && (
        <details>
          <summary>{plan.own ? 'Cancel this plan' : 'Can’t make it?'}</summary>
          <form className="row" onSubmit={ask(plan.own ? 'cancel' : 'leave')}>
            <input name="reason" maxLength={100} placeholder="Reason (optional)" aria-label="Reason" />
            {plan.own && info.weekly && <label className="row"><input type="checkbox" name="keep" defaultChecked /> Cancel this week only</label>}
            <button data-confirm={plan.own ? 'Cancel this plan? Everyone who asked to join is told.' : 'Leave this plan? The host is told.'}>{plan.own ? 'Confirm cancellation' : 'Leave plan'}</button>
          </form>
        </details>
      )}
    </div>
  )
}