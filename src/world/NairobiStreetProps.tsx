import { useMemo } from 'react'
import { DoubleSide } from 'three'
import { PAVEMENT } from './geometry/ground'
import type { LoadedZone } from './zone/loadZone'

type PropSite = { x: number; z: number; yaw: number; kind: 'kiosk' | 'drain' | 'sign' | 'shelter' }
const CBD_ROADS = /uhuru highway|harambee avenue|kenyatta avenue|parliament road|city hall way|moi avenue|haile selassie avenue|kimathi street|kicc/i

function roadsideSites(zone: LoadedZone): PropSite[] {
  const { file, index } = zone
  const q = file.q
  const sites: PropSite[] = []
  const pushClear = (x: number, z: number, yaw: number, kind: PropSite['kind']) => {
    // All clutter goes onto mapped sidewalk widths, not carriageways or building footprints.
    if (!Number.isFinite(x + z) || index.buildingAt(x, z)) return
    sites.push({ x, z, yaw, kind })
  }
  for (const road of file.roads) {
    const pavement = PAVEMENT[road.k]
    if (!pavement || road.e || road.br || road.lk || !road.n || !CBD_ROADS.test(road.n)) continue
    let distanceAlong = 0
    let nextDrain = 24 + (road.p[0]! % 17)
    let nextSign = 96 + (road.p[1]! % 45)
    let nextKiosk = 190 + (road.p[0]! % 90)
    for (let i = 0; i + 3 < road.p.length; i += 2) {
      const ax = road.p[i]! / q, az = road.p[i + 1]! / q
      const dx = road.p[i + 2]! / q - ax, dz = road.p[i + 3]! / q - az
      const segment = Math.hypot(dx, dz)
      if (segment < 0.5) continue
      const ux = dx / segment, uz = dz / segment
      const yaw = Math.atan2(dx, dz)
      const curbOffset = road.w / 2 + pavement * 0.68 + 0.35
      while (distanceAlong + segment >= nextDrain && sites.length < 260) {
        const t = (nextDrain - distanceAlong) / segment
        const x = ax + dx * t, z = az + dz * t
        // Grates at curb level, paired by side; keep them beyond the traffic lane edge.
        for (const side of [-1, 1]) pushClear(x + -uz * curbOffset * side, z + ux * curbOffset * side, yaw, 'drain')
        nextDrain += 48
      }
      while (distanceAlong + segment >= nextSign && sites.length < 260) {
        const t = (nextSign - distanceAlong) / segment
        const x = ax + dx * t, z = az + dz * t
        pushClear(x - uz * curbOffset, z + ux * curbOffset, yaw, 'sign')
        nextSign += 135
      }
      while (distanceAlong + segment >= nextKiosk && sites.length < 260) {
        const t = (nextKiosk - distanceAlong) / segment
        const x = ax + dx * t, z = az + dz * t
        pushClear(x + uz * curbOffset, z - ux * curbOffset, yaw + Math.PI, 'kiosk')
        nextKiosk += 290
      }
      distanceAlong += segment
    }
  }
  // Use actual mapped matatu stage POIs; locate the closest named-road sidewalk edge.
  for (const poi of file.pois.filter((item) => item.k === 'stage')) {
    let best: { distance: number; x: number; z: number; yaw: number; side: number } | undefined
    const px = poi.x / q, pz = poi.z / q
    for (const road of file.roads) {
      const pavement = PAVEMENT[road.k]
      if (!pavement || road.e || road.br || road.lk || !road.n || !CBD_ROADS.test(road.n)) continue
      for (let i = 0; i + 3 < road.p.length; i += 2) {
        const ax = road.p[i]! / q, az = road.p[i + 1]! / q
        const dx = road.p[i + 2]! / q - ax, dz = road.p[i + 3]! / q - az
        const len2 = dx * dx + dz * dz
        if (len2 < 0.25) continue
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2))
        const x = ax + dx * t, z = az + dz * t
        const ux = dx / Math.sqrt(len2), uz = dz / Math.sqrt(len2)
        const yaw = Math.atan2(dx, dz), offset = road.w / 2 + pavement * 0.68 + 0.4
        for (const side of [-1, 1]) {
          const sx = x - uz * offset * side, sz = z + ux * offset * side
          const distance = Math.hypot(sx - px, sz - pz)
          if (distance < 24 && (!best || distance < best.distance)) best = { distance, x: sx, z: sz, yaw, side }
        }
      }
    }
    if (best) pushClear(best.x, best.z, best.yaw + (best.side < 0 ? Math.PI : 0), 'shelter')
  }
  return sites
}

/** Sidewalk-only Kenyan kiosks, mapped stage shelters, curb drains and road-safety signs. */
export function NairobiStreetProps({ zone }: { zone: LoadedZone }) {
  const sites = useMemo(() => roadsideSites(zone), [zone])
  return <group name="nairobi-mapped-roadside-props">
    {sites.map((site, i) => <group key={`${site.kind}-${i}`} position={[site.x, 0, site.z]} rotation-y={site.yaw}>
      {site.kind === 'kiosk' && <group>
        <mesh position={[0, 1.05, 0]} castShadow><boxGeometry args={[2.1, 2.1, 1.65]} /><meshStandardMaterial color={i % 2 ? '#087b49' : '#c92b32'} roughness={0.82} /></mesh>
        <mesh position={[0, 1.48, 0.84]}><boxGeometry args={[1.25, 0.45, 0.035]} /><meshStandardMaterial color="#17212b" /></mesh>
        <mesh position={[0, 2.2, 0]}><boxGeometry args={[2.5, 0.12, 2]} /><meshStandardMaterial color={i % 2 ? '#0a9b60' : '#e23d43'} /></mesh>
        <mesh position={[0, 2.3, 0]}><coneGeometry args={[1.25, 0.45, 4]} /><meshStandardMaterial color={i % 2 ? '#057444' : '#b9232a'} side={DoubleSide} /></mesh>
        <mesh position={[0, 0.73, 0.87]}><boxGeometry args={[1.2, 0.06, 0.22]} /><meshStandardMaterial color="#bea66d" /></mesh>
        <mesh position={[0, 1.78, 0.89]}><planeGeometry args={[1.35, 0.28]} /><meshBasicMaterial color="#ffffff" /></mesh>
      </group>}
      {site.kind === 'shelter' && <group>
        {[-1.8, 1.8].map((x) => <mesh key={`post-${x}`} position={[x, 1.55, 0]} castShadow><boxGeometry args={[0.12, 3.1, 0.12]} /><meshStandardMaterial color="#eab308" metalness={0.48} roughness={0.48} /></mesh>)}
        <mesh position={[0, 2.75, 0]} castShadow><boxGeometry args={[4, 0.18, 1.5]} /><meshStandardMaterial color="#1769a6" metalness={0.24} roughness={0.54} /></mesh>
        <mesh position={[0, 1.25, -0.55]}><boxGeometry args={[3.4, 0.14, 0.48]} /><meshStandardMaterial color="#26627f" metalness={0.45} /></mesh>
        {[-1.3, 1.3].map((x) => <mesh key={`leg-${x}`} position={[x, 0.62, -0.55]}><boxGeometry args={[0.1, 1.15, 0.12]} /><meshStandardMaterial color="#556575" metalness={0.65} /></mesh>)}
        <mesh position={[0, 2.05, -0.03]}><boxGeometry args={[3.5, 0.7, 0.08]} /><meshStandardMaterial color="#2c81bb" transparent opacity={0.58} /></mesh>
        <mesh position={[2.03, 0.72, 0]}><cylinderGeometry args={[0.055, 0.055, 1.44, 8]} /><meshStandardMaterial color="#f2c230" metalness={0.55} /></mesh>
      </group>}
      {site.kind === 'sign' && <group position={[0, 0, 0]}>
        <mesh position={[0, 1.25, 0]}><cylinderGeometry args={[0.055, 0.075, 2.5, 8]} /><meshStandardMaterial color="#f1c40f" metalness={0.56} /></mesh>
        <mesh position={[0, 2.22, 0.02]} rotation={[0, 0, Math.PI / 4]}><boxGeometry args={[0.9, 0.9, 0.08]} /><meshStandardMaterial color="#f4d21f" /></mesh>
        <mesh position={[0, 2.22, 0.07]}><planeGeometry args={[0.58, 0.58]} /><meshBasicMaterial color="#111827" /></mesh>
      </group>}
      {site.kind === 'drain' && <group position={[0, 0.1, 0]}>
        <mesh><boxGeometry args={[1.15, 0.08, 0.56]} /><meshStandardMaterial color="#33383b" metalness={0.84} roughness={0.4} /></mesh>
        {Array.from({ length: 6 }, (_, j) => <mesh key={j} position={[-0.48 + j * 0.19, 0.05, 0]}><boxGeometry args={[0.055, 0.025, 0.49]} /><meshStandardMaterial color="#101416" metalness={0.9} /></mesh>)}
      </group>}
    </group>)}
  </group>
}
