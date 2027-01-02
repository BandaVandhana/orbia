import { useRef, useState } from 'react'

export default function MemoryAlbum({ memories, base = '/api/photos', own = true }) {
  const photos = memories.flatMap((m) => (m.photos || []).map((id) => ({ id, title: m.title, memory: m.id })))
  const viewer = useRef(null)
  const [index, setIndex] = useState(0)
  if (!photos.length) return own ? <p>Add photos to a memory and your album builds itself here.</p> : null
  const at = Math.min(index, photos.length - 1)
  const current = photos[at]
  const step = (by) => setIndex((at + by + photos.length) % photos.length)

  return (
    <>
      <div className="album">
        {photos.map((p, i) => (
          <button key={p.id} type="button" aria-label={`Open photo from ${p.title}`} onClick={() => { setIndex(i); viewer.current.showModal() }}>
            <img src={`${base}/${p.id}`} alt="" loading="lazy" />
            <span>{p.title}</span>
          </button>
        ))}
      </div>
      <dialog ref={viewer} className="viewer" aria-label="Photo viewer" onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1) }}>
        <img src={`${base}/${current.id}`} alt={`From ${current.title}`} />
        <p>{current.title} · {at + 1} of {photos.length}</p>
        <div className="row">
          <button type="button" onClick={() => step(-1)}>‹ Previous</button>
          <button type="button" onClick={() => step(1)}>Next ›</button>
          {own && <button type="button" onClick={() => { viewer.current.close(); document.getElementById(`memory-${current.memory}`)?.scrollIntoView({ block: 'center' }) }}>Go to memory</button>}
          <button type="button" onClick={() => viewer.current.close()}>Close</button>
        </div>
      </dialog>
    </>
  )
}