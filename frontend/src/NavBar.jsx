const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  plans: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
  groups: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-4 3-6 6-6s6 2 6 6M16 11a3 3 0 100-6M18 14c2 1 3 3 3 6',
  inbox: 'M6 17v-6a6 6 0 0112 0v6l2 2H4zM10 21h4',
  corner: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-5 4-7 8-7s8 2 8 7',
  host: 'M12 5v14M5 12h14',
  people: 'M11 19a8 8 0 100-16 8 8 0 000 16zM17 17l4 4',
}

export function Icon({ name }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
}

import { useRef } from 'react'
import Settings from './Settings.jsx'

const TABS = [['home', 'Discover'], ['plans', 'Plans'], ['host', 'Host'], ['groups', 'Groups'], ['people', 'People'], ['inbox', 'Activity'], ['corner', 'Corner']]

export default function NavBar({ tab, go, unread, messages, themeButton, csrf, onLogout }) {
  const menu = useRef(null)
  return (
    <>
      <div className="theme-float">
        {themeButton}
        <button type="button" className="theme-toggle" aria-label="Settings" title="Settings" aria-haspopup="dialog" onClick={() => menu.current.showModal()}>
          <svg className="gear" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 .5-1.5-1L15 4H9l-.5 2.5-1.5 1L5 7l-2 4 2 1-2 1 2 4 2-.5 1.5 1L9 20h6l.5-2.5 1.5-1 2 .5 2-4z" /></svg>
        </button>
      </div>
      <dialog ref={menu} className="confirm settings-menu" aria-label="Settings" onClick={(e) => e.target === e.currentTarget && menu.current.close()}>
        <div>
          <div className="row between"><h2>Settings</h2><button type="button" aria-label="Close settings" onClick={() => menu.current.close()}>✕</button></div>
          <Settings csrf={csrf} onLogout={onLogout} />
        </div>
      </dialog>
      <nav aria-label="Main">
        {TABS.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
            {label}{id === 'inbox' && unread ? ` (${unread})` : ''}{id === 'people' && messages ? ` (${messages})` : ''}
          </button>
        ))}
      </nav>
    </>
  )
}