export default function MemoryAlbum({ memories }) {
  const photos = memories.flatMap((m) => (m.photos || []).map((id) => ({ id, title: m.title, memory: m.id })))
  if (!photos.length) return <p>Add photos to a memory and your album builds itself here.</p>
  return (
    <div className="album">
      {photos.map((p) => (
        <a key={p.id} href={`#memory-${p.memory}`} onClick={(e) => { e.preventDefault(); document.getElementById(`memory-${p.memory}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>
          <img src={`/api/photos/${p.id}`} alt={p.title} loading="lazy" />
          <span>{p.title}</span>
        </a>
      ))}
    </div>
  )
}