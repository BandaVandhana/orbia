import { useEffect, useState } from 'react'
import { call } from './social.js'

const KINDS = {
  Communities: /replied to your post|joined your community|New outing in|New posts in/i,
  Messages: /message/i,
  Connections: /connect/i,
  Comments: /comment/i,
  Outings: /./,
}
const kindOf = (text) => Object.keys(KINDS).find((k) => KINDS[k].test(text))
const NAMES = { groups: 'Groups', people: 'People', corner: 'Corner', plans: 'Plans' }
const TARGET = { Communities: 'groups', Messages: 'people', Connections: 'people', Comments: 'corner', Outings: 'plans' }

export default function Notifications({ notices, onRead, onClear, onOpen }) {
  const [filter, setFilter] = useState('All')
  const [mine, setMine] = useState(null)
  useEffect(() => { call('/activity').then(setMine).catch(() => {}) }, [])
  const shown = notices.filter((n) => filter === 'All' || kindOf(n.text) === filter)
  return (
    <>
      {mine && <p className="card">Your activity: {mine.attended} attended · {mine.hosted} hosted · {mine.posts} community posts</p>}
      <h2>Notifications</h2>
      <div className="row">
        {['All', ...Object.keys(KINDS)].map((k) => <button key={k} className={filter === k ? 'chip selected' : 'chip'} aria-pressed={filter === k} onClick={() => setFilter(k)}>{k}</button>)}
      </div>
      {notices.some((n) => n.unread) && <button onClick={onRead}>Mark all read</button>}
      {notices.length > 0 && <button onClick={onClear} data-confirm="Clear all notifications?">Clear all</button>}
      {shown.map((n) => (
        <div className="card" key={n.id}>
          {n.unread && <b>● New · </b>}{n.text}
          <div><button className="text" onClick={() => onOpen(TARGET[kindOf(n.text)])}>Open {NAMES[TARGET[kindOf(n.text)]]}</button></div>
        </div>
      ))}
      {!shown.length && <p>Nothing here yet.</p>}
    </>
  )
}