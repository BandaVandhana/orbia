import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// Area centres only (approximate). Exact meeting places are never put on the map.
const CENTRES = {
  'Central Bengaluru': [12.9763, 77.5929],
  Indiranagar: [12.9784, 77.6408],
  Koramangala: [12.9352, 77.6245],
  Jayanagar: [12.925, 77.5938],
  Basavanagudi: [12.9416, 77.5755],
  Malleshwaram: [13.0031, 77.5643],
  'HSR Layout': [12.9116, 77.6474],
  Whitefield: [12.9698, 77.75],
  'Electronic City': [12.8452, 77.6602],
  Yelahanka: [13.1007, 77.5963],
}
export const AREAS = Object.keys(CENTRES)

export default function PlanMap({ plans, onPick, venues = [], onVenue }) {
  const box = useRef(null)
  const pins = useRef(null)

  useEffect(() => {
    const map = L.map(box.current, { scrollWheelZoom: false }).setView([12.96, 77.62], 11)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(map)
    pins.current = L.layerGroup().addTo(map)
    return () => map.remove()
  }, [])

  useEffect(() => {
    pins.current.clearLayers()
    AREAS.forEach((area) => {
      const count = plans.filter((p) => p.area === area).length
      if (!count) return
      L.circleMarker(CENTRES[area], { radius: 10 + Math.min(count, 8), color: '#4a7262', fillOpacity: 0.6 })
        .bindTooltip(`${area}: ${count} ${count === 1 ? 'plan' : 'plans'}`)
        .on('click', () => onPick(area))
        .addTo(pins.current)
    })
    venues.forEach(({ name, area, point }) => {
      L.circleMarker(point, { radius: 6, color: '#c2456b', fillOpacity: 0.9 })
        .bindTooltip(`${name}: tap to host here`)
        .on('click', () => onVenue(area, name))
        .addTo(pins.current)
    })
  }, [plans, onPick, venues, onVenue])

  return <div ref={box} aria-label="Map of plan areas and public venues" style={{ height: 280, borderRadius: 18, margin: '12px 0', position: 'relative', zIndex: 0 }} />
}