import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export default function MapPicker({ pin, onPick }) {
  const box = useRef(null)
  const map = useRef(null)
  const marker = useRef(null)
  const pick = useRef(onPick)
  useEffect(() => { pick.current = onPick }, [onPick])

  useEffect(() => {
    map.current = L.map(box.current, { scrollWheelZoom: false }).setView([12.97, 77.6], 12)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(map.current)
    map.current.on('click', (e) => pick.current({ lat: e.latlng.lat.toFixed(5), lng: e.latlng.lng.toFixed(5) }))
    return () => { map.current.remove(); marker.current = null }
  }, [])

  useEffect(() => {
    marker.current?.remove()
    marker.current = pin ? L.circleMarker([pin.lat, pin.lng], { radius: 9, color: '#c2456b', fillOpacity: 0.8 }).addTo(map.current) : null
  }, [pin])

  return <div ref={box} aria-label="Tap the map to mark the meeting spot" style={{ height: 260, borderRadius: 18, position: 'relative', zIndex: 0 }} />
}