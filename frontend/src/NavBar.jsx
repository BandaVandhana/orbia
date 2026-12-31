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

const TABS = [['home', 'Discover'], ['plans', 'Plans'], ['host', 'Host'], ['groups', 'Groups'], ['people', 'People'], ['inbox', 'Activity'], ['corner', 'Corner']]

export default function NavBar({ tab, go, unread, themeButton }) {
  return (
    <>
      <div className="theme-float">{themeButton}</div>
      <nav aria-label="Main">
        {TABS.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
            {label}{id === 'inbox' && unread ? ` (${unread})` : ''}
          </button>
        ))}
      </nav>
    </>
  )
}