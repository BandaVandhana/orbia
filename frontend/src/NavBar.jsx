import { useState } from 'react'

const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  plans: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
  groups: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-4 3-6 6-6s6 2 6 6M16 11a3 3 0 100-6M18 14c2 1 3 3 3 6',
  inbox: 'M6 17v-6a6 6 0 0112 0v6l2 2H4zM10 21h4',
  corner: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-5 4-7 8-7s8 2 8 7',
  host: 'M12 5v14M5 12h14',
  people: 'M11 19a8 8 0 100-16 8 8 0 000 16zM17 17l4 4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
}

export function Icon({ name }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
}

const MAIN = [['home', 'Discover'], ['plans', 'Plans'], ['groups', 'Groups'], ['inbox', 'Activity'], ['corner', 'Corner']]
const MORE = [['host', 'Host'], ['people', 'People']]

export default function NavBar({ tab, go, unread, themeButton, onLogout }) {
  const [open, setOpen] = useState(false)
  const item = ([id, label]) => (
    <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => { setOpen(false); go(id) }}>
      <Icon name={id} />
      <span>{label}{id === 'inbox' && unread ? ` (${unread})` : ''}</span>
    </button>
  )
  return (
    <nav aria-label="Main" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <strong className="brand">ORBIA</strong>
      {MAIN.map(item)}
      <button className="more-toggle" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="more" /><span>More</span></button>
      <div className={open ? 'more open' : 'more'}>
        {MORE.map(item)}
        {themeButton}
        <button onClick={onLogout}>Log out</button>
      </div>
    </nav>
  )
}