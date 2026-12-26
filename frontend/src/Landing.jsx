import { useEffect, useRef } from 'react'
import { SCENES, SKY } from './filmScenes.js'
import './Landing.css'

const clamp = (v) => Math.max(0, Math.min(1, v))

// Built once, so React never re-creates the scenes while you scroll.
const STORY = SCENES.map(([title, text, art], i) => `
  <section class="scene">
    <div class="copy">
      <h2>${title.split(' ').map((w, j) => `<span class="w" data-at="${j * 0.1}">${w}</span>`).join('')}</h2>
      <p>${text}</p>${i ? '' : '<p><b>Scroll to begin ↓</b></p>'}
    </div>
    <svg viewBox="0 0 500 380" role="img" aria-label="${title}">
      <circle cx="250" cy="190" r="185" fill="#fff7"/><circle class="bob" cx="70" cy="70" r="16" fill="#fff"/>
      <circle class="bob" cx="445" cy="200" r="10" fill="#fff" style="animation-delay:-1s"/>${art}
    </svg>
  </section>`).join('')

export default function Landing({ onSignup, onLogin, error }) {
  const film = useRef(null)
  const finale = useRef(null)

  useEffect(() => {
    const root = film.current
    const q = (s) => root.querySelector(s)

    function scroll() {
      const n = SCENES.length
      const width = q('.stage').clientWidth
      const p = clamp(-root.getBoundingClientRect().top / (root.offsetHeight - window.innerHeight || 1))
      const x = p * (n - 0.6)
      const i = Math.min(n - 1, Math.floor(x))
      const t = clamp((x - i - 0.35) / 0.65)
      const pos = Math.min(n - 1, i + t * t * (3 - 2 * t))

      q('.track').style.transform = `translateX(${-pos * width}px)`
      q('.far').style.translate = `${-pos * width * 0.15}px`
      q('.near').style.translate = `${-pos * width * 0.35}px`
      q('.bar').style.width = `${p * 100}%`
      q('.stage').style.backgroundColor = SKY[Math.round(pos)]
      q('.stage').style.filter = `saturate(${0.3 + pos * 0.1})`
      root.querySelectorAll('.scene').forEach((scene, index) => {
        const local = clamp((x - index + 0.65) / 0.8)
        scene.querySelectorAll('[data-at]').forEach((el) => el.classList.toggle('on', local >= +el.dataset.at))
      })
    }

    function clock() {
      const d = new Date()
      const m = d.getMinutes()
      root.querySelector('.hh')?.setAttribute('transform', `rotate(${(d.getHours() % 12) * 30 + m / 2} 410 80)`)
      root.querySelector('.mm')?.setAttribute('transform', `rotate(${m * 6} 410 80)`)
      const label = root.querySelector('.now')
      if (label) label.textContent = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    }

    scroll()
    clock()
    const timer = setInterval(clock, 10000)
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', scroll)
    return () => {
      clearInterval(timer)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', scroll)
    }
  }, [])

  return (
    <div className="film-root">
      <div className="film" ref={film}>
        <div className="stage">
          <div className="bar" />
          <div className="top">
            <button className="skip" onClick={onLogin}>Log in</button>
            <button className="skip" onClick={() => finale.current.scrollIntoView({ behavior: 'smooth' })}>Skip story</button>
          </div>
          <div className="far" />
          <div className="near" />
          <div className="track" dangerouslySetInnerHTML={{ __html: STORY }} />
        </div>
      </div>
      <div className="film-finale" ref={finale}>
        <h1>Stop Waiting. Start Exploring Together.</h1>
        <div className="actions">
          <button className="go" onClick={onSignup}>Start exploring</button>
          <button className="secondary" onClick={onLogin}>Log in</button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  )
}