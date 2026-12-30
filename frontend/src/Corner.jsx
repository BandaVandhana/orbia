import { useEffect, useRef, useState } from 'react'
import { Icon } from './NavBar.jsx'
import MemoryAlbum from './MemoryAlbum.jsx'
import { call } from './social.js'

const VISIBILITY = ['Only me', 'My communities', 'Public']

export default function Corner({ session, data, style, chips, save, restyle, pickImage, addPhoto, csrf, setStyle, toast, reload, onPreview }) {
  async function memory(id, action, body, message) {
    try {
      const result = await call(`/memories/${id}/${action}`, body, csrf)
      setStyle({ ...result, v: style.v })
      if (action === 'delete') await reload()
      toast(message)
    } catch (e) {
      toast(e.message)
    }
  }
  const settings = useRef(null)
  const [info, setInfo] = useState({})
  useEffect(() => { call('/memory-info').then((r) => setInfo(r.info)).catch(() => {}) }, [data.mem.length])
  function editBio() {
    const panel = settings.current
    panel.open = true
    panel.querySelector('input[name=bio]').focus({ preventScroll: true })
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  const image = (kind) => `/api/people/${style.id}/${kind}?v=${style.v}`
  const picker = (kind) => <input className="hidden-file" type="file" accept="image/*" aria-label={kind === 'avatar' ? 'Profile picture' : 'Cover image'} onChange={(e) => pickImage(kind, e.target)} />

  return (
    <div className={`layout-${style.layout}`}>
      <div className="hero-card">
        <div className="hero-art" style={style.cover ? { backgroundImage: `url(${image('cover')})` } : undefined}>
          <label className="cover-edit" title={style.cover ? 'Change cover' : 'Add cover'}>{picker('cover')}<span><Icon name="host" /></span></label>
        </div>
        <div className="hero-body">
          <div className="who">
            <h1>{session.name}</h1>
            <label title="Add or change profile picture">
              {picker('avatar')}
              <span className="head">{style.avatar ? <img src={image('avatar')} alt="Your profile" /> : <Icon name="corner" />}</span>
            </label>
          </div>
          <button type="button" className="bio-edit" onClick={editBio}>
            <span>{data.bio || 'Add a line about you.'}</span>
            <small>✏️ Edit in Customise my corner</small>
          </button>
          <div className="row">
            {style.cover && <button onClick={() => restyle({ kind: 'cover', image: '' })} data-confirm="Remove your cover image?">Remove cover</button>}
            {style.avatar && <button onClick={() => restyle({ kind: 'avatar', image: '' })} data-confirm="Remove your profile picture?">Remove profile picture</button>}
          </div>
        </div>
      </div>

      <details className="card" ref={settings}>
        <summary>Customise my corner</summary>
        <form className="row" key={data.bio} onSubmit={(e) => { e.preventDefault(); save('bio', { text: e.currentTarget.bio.value }, 'Intro saved') }}>
          <input name="bio" defaultValue={data.bio} placeholder="About you" aria-label="About you" />
          <button>Save</button>
        </form>
        <label>Theme (colours the whole app)<select value={style.theme} onChange={(e) => restyle({ theme: e.target.value })}>{['sage', 'lavender', 'peach', 'sky'].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Layout<select value={style.layout} onChange={(e) => restyle({ layout: e.target.value })}>{['stack', 'grid', 'journal'].map((x) => <option key={x}>{x}</option>)}</select></label>
        <div className="row">
          <button onClick={() => save('found', { value: !data.found })}>Discoverable: {data.found ? 'on' : 'off'}</button>
          <button onClick={onPreview}>See comments and reactions</button>
        </div>
      </details>

      <h2>Interests</h2>
      {chips}

      <h2>Thoughts</h2>
      <form onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; if (await save('thought', Object.fromEntries(new FormData(form)), 'Thought saved')) form.reset() }}>
        <textarea name="text" placeholder="Write something" aria-label="Thought" />
        <select name="vis" aria-label="Who can see this">{VISIBILITY.map((v) => <option key={v}>{v}</option>)}</select>
        <button className="go">Save thought</button>
      </form>
      <div className="posts">
        {data.posts.map((p) => <div className="card" key={p.id}><p>{p.text}</p><small>{p.vis}</small> <button className="text" onClick={() => save('delete-thought', { id: p.id })} data-confirm="Delete this? It can’t be undone.">Delete</button></div>)}
      </div>

      <h2>Memories</h2>
      {!data.found && <p>Shared memories appear to others only when Discoverable is on.</p>}
      {!data.mem.length && <p>Attend a plan and your first memory appears here.</p>}
      <MemoryAlbum memories={data.mem} />
      {data.mem.map((m) => (
        <form className="card" id={`memory-${m.id}`} key={m.id} onSubmit={(e) => { e.preventDefault(); save('memory', { id: m.id, text: e.currentTarget.note.value }, 'Memory saved') }}>
          <h3>{m.title}</h3>
          <small>{style.dates[m.id] ? new Date(`${style.dates[m.id]}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Earlier'}</small>
          {info[m.id] && (
            <p>📍 {[info[m.id].place, info[m.id].area].filter(Boolean).join(', ')}<br />
              <small>With {info[m.id].people.join(', ') || 'no one else listed'} · only you see this</small></p>
          )}
          <div className="row">
            {(m.photos || []).map((id) => (
              <span key={id}>
                <img className="photo" src={`/api/photos/${id}`} alt={`From ${m.title}`} />
                <button type="button" className="text" onClick={() => save('delete-photo', { id })} data-confirm="Remove this?">Remove</button>
              </span>
            ))}
          </div>
          <label>{<input className="hidden-file" type="file" accept="image/*" multiple aria-label="Add a photo" onChange={(e) => addPhoto(m.id, e.target)} />}<span className="pill">Add photos (up to 4)</span></label>
          <textarea name="note" defaultValue={m.note} placeholder="What do you want to remember?" aria-label={`Note for ${m.title}`} />
          <label>Who can see it<select value={style.shares?.[m.id] || 'Only me'} onChange={(e) => memory(m.id, 'share', { vis: e.target.value }, 'Visibility updated')}>{VISIBILITY.map((v) => <option key={v}>{v}</option>)}</select></label>
          <small>Before sharing, check that people in your photos are okay with it.</small>
          <div className="row">
            <button>Save note</button>
            <button type="button" onClick={() => memory(m.id, 'delete', {}, 'Memory deleted')} data-confirm="Delete this memory and its photos?">Delete memory</button>
          </div>
        </form>
      ))}
    </div>
  )
}