/** KICC courtyard and rooftop retained around the replacement animated lift. */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import { CanvasTexture, DoubleSide, Mesh, MeshStandardMaterial, PointLight, SRGBColorSpace } from 'three'
import { runtime } from '../state/runtime'
import { KICC_ENTRY_APRON, KICC_LOBBY, kiccLobbyWallAngles } from './kiccEntry'

type V = [number, number, number]
const n = (count: number) => Array.from({ length: count }, (_, i) => i)
const ROOF_Y = 105.9

function words(text: string, back: string, ink: string, w = 1024, h = 160) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  const c = el.getContext('2d')
  if (c) {
    if (back) {
      c.fillStyle = back
      c.fillRect(0, 0, w, h)
    }
    c.fillStyle = ink
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = `bold ${h * 0.7}px sans-serif`
    c.fillText(text, w / 2, h / 2, w - 20)
  }
  const texture = new CanvasTexture(el)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** A lit box for outdoors. */
function Box({ at, size, colour }: { at: V; size: V; colour: string }) {
  return (
    <mesh position={at}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={colour} />
    </mesh>
  )
}
/** A flat-coloured box for indoors, the same by day and night. */
function Courtyard() {
  const logo = useMemo(() => words('KICC', '', '#c2603c', 512, 200), [])
  const door = useMemo(() => words('KENYATTA INTERNATIONAL CONVENTION CENTRE', '#9c2028', '#f4e7c8'), [])
  return (
    <group>
      {/* Paved approach with a chequered pattern, steps and lettering. */}
      {n(12).map((i) => n(8).map((k) => <Box key={`${i}:${k}`} at={[-44 + i * 2, 0.04, -1 + k * 2]} size={[1.96, 0.05, 1.96]} colour={(i + k) % 2 ? '#b98a6c' : '#d8b595'} />))}
      <mesh position={[-25, 0.09, 6]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]}>
        <planeGeometry args={[9, 3.5]} />
        <meshStandardMaterial map={logo} transparent />
      </mesh>
      {/* Entrance canopy, doors and sign. */}
      <Box at={[-18, 4.6, 6]} size={[4, 0.6, 13]} colour="#8c8173" />
      {[0, 12].map((z) => <Box key={z} at={[-19.5, 2.2, z]} size={[0.6, 4.4, 0.6]} colour="#8c8173" />)}
      {/* Sliding glass leaves are held open to leave a clear walk-in entrance. */}
      {[3.7, 8.3].map((z) => <Box key={z} at={[-17.2, 1.6, z]} size={[0.2, 3.2, 2]} colour="#26343c" />)}
      <mesh position={[-20.05, 4.6, 6]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[12.6, 0.9]} />
        <meshStandardMaterial map={door} />
      </mesh>
      {/* Flower beds. */}
      {[-2.6, 14.6].map((z) => (
        <group key={z}>
          <Box at={[-33, 0.3, z]} size={[20, 0.6, 1.4]} colour="#b7a58e" />
          {n(20).map((i) => <Box key={i} at={[-42.5 + i, 0.75, z]} size={[0.6, 0.35, 0.9]} colour={i % 3 ? '#b8232c' : '#3f7a35'} />)}
        </group>
      ))}
      {/* Tiered marble monument and a bronze seated Mzee Jomo Kenyatta figure. */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[4.3, 4.2, 4.3]} position={[-42, 4.2, 6]} />
      </RigidBody>
      <Box at={[-42, 0.2, 6]} size={[8.5, 0.4, 8.5]} colour="#e5ded0" />
      <Box at={[-42, 0.58, 6]} size={[6.4, 0.34, 6.4]} colour="#d6ccbb" />
      <Box at={[-42, 2.05, 6]} size={[3.6, 2.6, 3.6]} colour="#a78a6e" />
      <Box at={[-42, 3.42, 6]} size={[4, 0.18, 4]} colour="#e7dfd0" />
      {/* Throne, robe, shoulders and head, all in aged bronze. */}
      <Box at={[-42, 4.05, 5.85]} size={[1.45, 1.05, 1.2]} colour="#59452d" />
      <Box at={[-42, 4.55, 5.22]} size={[1.5, 1.7, 0.2]} colour="#625037" />
      <mesh position={[-42, 5.05, 6.02]}><cylinderGeometry args={[0.42, 0.58, 1.45, 12]} /><meshStandardMaterial color="#574329" metalness={0.72} roughness={0.4} /></mesh>
      <mesh position={[-42, 6.08, 6.02]}><sphereGeometry args={[0.34, 16, 12]} /><meshStandardMaterial color="#574329" metalness={0.72} roughness={0.38} /></mesh>
      {/* Seated legs and the right arm holding an irungu fly-whisk. */}
      <mesh position={[-42.35, 4.0, 6.65]} rotation={[Math.PI / 2, 0, -0.18]}><cylinderGeometry args={[0.19, 0.23, 1.05, 10]} /><meshStandardMaterial color="#574329" metalness={0.72} roughness={0.4} /></mesh>
      <mesh position={[-41.65, 4.0, 6.65]} rotation={[Math.PI / 2, 0, 0.18]}><cylinderGeometry args={[0.19, 0.23, 1.05, 10]} /><meshStandardMaterial color="#574329" metalness={0.72} roughness={0.4} /></mesh>
      <mesh position={[-41.38, 5.25, 6]} rotation={[0.25, 0, -0.55]}><cylinderGeometry args={[0.09, 0.12, 0.95, 8]} /><meshStandardMaterial color="#574329" metalness={0.75} roughness={0.35} /></mesh>
      <mesh position={[-41.02, 5.75, 6]} rotation={[0, 0, -0.45]}><coneGeometry args={[0.28, 0.72, 8]} /><meshStandardMaterial color="#806641" metalness={0.45} roughness={0.62} /></mesh>
      {/* Stone rims round the mapped pools. */}
      {[[-54, -18, -49, -17], [-87, -52, -34, -1], [-38, -11, -20, -4], [-73, -46, -3, 12]].map(([a = 0, b = 0, c = 0, d = 0]) => (
        <group key={`${a}:${c}`}>
          {[c, d].map((z) => <Box key={z} at={[(a + b) / 2, 0.18, z]} size={[b - a, 0.36, 0.5]} colour="#cfc6b6" />)}
          {[a, b].map((x) => <Box key={x} at={[x, 0.18, (c + d) / 2]} size={[0.5, 0.36, d - c]} colour="#cfc6b6" />)}
        </group>
      ))}
    </group>
  )
}


/** South-facing entrance aligned with the open doorway in the ground-floor lobby. */
function KiccEntrance() {
  return (
    <group name="kicc-main-entrance">
      {/* A short paved approach leads directly to the lobby opening at z=+14.5. */}
      {n(6).map((i) => (
        <Box key={i} at={[1, 0.06, 17 + i * 2.2]} size={[8, 0.12, 2.12]} colour={i % 2 ? '#c8b89f' : '#d5c7b2'} />
      ))}
      {/* A strong red stone portal sits directly over the walkable lobby opening. */}
      <Box at={[-3.25, 2.2, 20.55]} size={[0.42, 4.4, 0.6]} colour="#9c2028" />
      <Box at={[5.25, 2.2, 20.55]} size={[0.42, 4.4, 0.6]} colour="#9c2028" />
      <Box at={[1, 4.45, 20.55]} size={[9, 0.4, 0.65]} colour="#9c2028" />
      <Box at={[1, 4.45, 23]} size={[9.2, 0.35, 4.2]} colour="#8c8173" />
      {/* Both glazed leaves are swung open against the jambs; the 4 m centre gap stays clear. */}
      <mesh position={[-1.05, 1.65, 20.62]} rotation={[0, 0.9, 0]}>
        <boxGeometry args={[2.1, 3.3, 0.1]} />
        <meshStandardMaterial color="#79a7b2" transparent opacity={0.48} metalness={0.22} roughness={0.18} />
      </mesh>
      <mesh position={[3.05, 1.65, 20.62]} rotation={[0, -0.9, 0]}>
        <boxGeometry args={[2.1, 3.3, 0.1]} />
        <meshStandardMaterial color="#79a7b2" transparent opacity={0.48} metalness={0.22} roughness={0.18} />
      </mesh>
      {/* Contrasting entry mat marks the actual clear path through the open doors. */}
      <Box at={[1, 0.13, 21.5]} size={[3.8, 0.06, 2.1]} colour="#b8232c" />
      <mesh position={[1, 4.55, 20.82]}>
        <planeGeometry args={[8.8, 0.85]} />
        <meshStandardMaterial map={useMemo(() => words('KICC · MAIN ENTRANCE', '#8f2028', '#f4e7c8', 1024, 128), [])} />
      </mesh>
    </group>
  )
}

function CourtyardFountain() {
  const plume = useRef<Mesh>(null)
  const ripple = useRef<Mesh>(null)
  const water = useRef<MeshStandardMaterial>(null)
  const innerWater = useRef<MeshStandardMaterial>(null)
  const lights = useRef<PointLight[]>([])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (plume.current) {
      plume.current.scale.y = 0.78 + Math.sin(t * 4.7) * 0.14
      plume.current.position.y = 2.2 + Math.sin(t * 2.3) * 0.12
    }
    const night = Math.max(0, Math.min(1, runtime.night))
    if (water.current) water.current.emissiveIntensity = 0.18 + night * 0.5
    if (innerWater.current) innerWater.current.emissiveIntensity = 0.28 + night * 0.7
    lights.current.forEach((light) => { light.intensity = night * 26 })
    if (ripple.current) {
      const phase = (t * 0.22) % 1
      ripple.current.scale.setScalar(0.6 + phase * 1.5)
    }
  })
  return (
    <group position={[-36, 0, -33]} name="kicc-octagonal-fountain">
      <mesh position={[0, 0.42, 0]} castShadow receiveShadow><cylinderGeometry args={[9.6, 10, 0.84, 8]} /><meshStandardMaterial color="#c8c0b2" roughness={0.72} /></mesh>
      <mesh position={[0, 0.88, 0]}><cylinderGeometry args={[8.85, 8.85, 0.12, 8]} /><meshStandardMaterial ref={water} color="#147da1" roughness={0.12} metalness={0.18} emissive="#0b5f83" emissiveIntensity={0.18} /></mesh>
      <mesh position={[0, 1.16, 0]}><cylinderGeometry args={[4.35, 4.7, 0.52, 8]} /><meshStandardMaterial color="#b9ad9b" roughness={0.65} /></mesh>
      <mesh position={[0, 1.44, 0]}><cylinderGeometry args={[3.9, 3.9, 0.1, 8]} /><meshStandardMaterial ref={innerWater} color="#1590b8" roughness={0.1} metalness={0.2} emissive="#04739b" emissiveIntensity={0.28} /></mesh>
      <mesh ref={plume} position={[0, 2.2, 0]}><cylinderGeometry args={[0.16, 0.55, 2.1, 12]} /><meshStandardMaterial color="#bcefff" transparent opacity={0.62} emissive="#178bb2" emissiveIntensity={0.22} /></mesh>
      <mesh ref={ripple} position={[0, 1.52, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[2.5, 2.7, 32]} /><meshBasicMaterial color="#c4f1ff" transparent opacity={0.4} /></mesh>
      {Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2
        return <mesh key={i} position={[Math.cos(angle) * 6.2, 1.35, Math.sin(angle) * 6.2]} rotation={[0.38, -angle, 0.3]}><cylinderGeometry args={[0.05, 0.11, 1.2, 8]} /><meshStandardMaterial color="#bcefff" transparent opacity={0.58} /></mesh>
      })}
      {[-1, 1].map((side, i) => <pointLight key={side} ref={(light) => { if (light) lights.current[i] = light }} position={[side * 5.2, 0.85, 0]} color={side < 0 ? '#38bdf8' : '#fbbf24'} intensity={0} distance={14} />)}
    </group>
  )
}

/** Walkable ground-floor foyer joined to the courtyard doors and the existing lift. */
function Lobby() {
  const { radius, segments } = KICC_LOBBY
  // The wall-gap angles are shared with the automated walk-through test.
  const wallAngles = kiccLobbyWallAngles()
  return (
    <group position={[1, 0, 6]} name="kicc-ground-floor-lobby">
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[0.04, radius]} position={[0, 0.04, 0]} />
        {wallAngles.map((angle) => (
          <CuboidCollider key={angle} args={[0.16, 4.8, (2 * Math.PI * radius / segments) * 0.58]}
            position={[Math.cos(angle) * radius, 4.8, Math.sin(angle) * radius]} rotation={[0, -angle, 0]} />
        ))}
        {/* Walkable south entrance continues from the courtyard doors through the open wall. */}
        {/* Continuous low-step apron joins the outdoor threshold to the circular lobby floor. */}
        <CuboidCollider
          args={[KICC_ENTRY_APRON.halfWidth, KICC_ENTRY_APRON.halfHeight, KICC_ENTRY_APRON.halfDepth]}
          position={[0, KICC_ENTRY_APRON.centerY, KICC_ENTRY_APRON.centerZ]}
        />
        {[-3.2, 3.2].map((x) => <CuboidCollider key={x} args={[0.16, 1.8, 4.2]} position={[x, 1.8, 18.2]} />)}
      </RigidBody>
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[radius, radius, 0.08, 48]} />
        <meshStandardMaterial color="#d2c7b4" roughness={0.78} />
      </mesh>
      <mesh position={[0, 0.04, 18.2]}>
        <boxGeometry args={[6.4, 0.08, 8.4]} />
        <meshStandardMaterial color="#c5b59d" roughness={0.78} />
      </mesh>
      {wallAngles.map((angle) => (
        <group key={`wall-${angle}`} position={[Math.cos(angle) * radius, 4.8, Math.sin(angle) * radius]} rotation-y={-angle}>
          <mesh>
            <boxGeometry args={[0.24, 9.6, (2 * Math.PI * radius / segments) * 0.9]} />
            <meshStandardMaterial color="#857a6d" roughness={0.58} />
          </mesh>
          <mesh position={[0, -0.15, 0]}>
            <boxGeometry args={[0.3, 0.35, (2 * Math.PI * radius / segments) * 0.94]} />
            <meshStandardMaterial color="#b98562" roughness={0.5} />
          </mesh>
        </group>
      ))}
      {/* Reception desk, seating and a warm ceiling light give the foyer a readable scale. */}
      <Box at={[-7.5, 1.1, -7]} size={[5.5, 1.5, 1.3]} colour="#5a4031" />
      <Box at={[-7.5, 1.9, -7]} size={[5.7, 0.16, 1.5]} colour="#c4a47c" />
      {[-2.4, 0, 2.4].map((z) => <Box key={z} at={[8, 0.55, z]} size={[2.4, 0.9, 1.2]} colour="#5b4840" />)}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const angle = (i / 6) * Math.PI * 2
        return <mesh key={`column-${i}`} position={[Math.cos(angle) * 11.2, 4.7, Math.sin(angle) * 11.2]}>
          <cylinderGeometry args={[0.32, 0.42, 9.4, 12]} />
          <meshStandardMaterial color="#b9a993" roughness={0.5} />
        </mesh>
      })}
      {/* Ring-shaped soffit leaves the lift shaft open above the moving glass cab. */}
      <mesh position={[0, 9.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[4.1, 7.5, 48]} />
        <meshStandardMaterial color="#d9cfbd" emissive="#f0d8a8" emissiveIntensity={0.22} side={DoubleSide} />
      </mesh>
      <pointLight position={[0, 8.8, 0]} color="#ffe4b4" intensity={32} distance={28} />
    </group>
  )
}

function PhotoVisitors() {
  const flashes = useRef<PointLight[]>([])
  const visitors = [
    // Rooftop deck: near the perimeter, safely outside the helipad and lift shaft.
    { x: -8, y: ROOF_Y, z: 3, yaw: 0.8, roof: true },
    { x: 9, y: ROOF_Y, z: -2, yaw: -0.7, roof: true },
    // Courtyard photo spots around the statue plinth and the fountain basin.
    { x: -49, y: 0, z: 11, yaw: 0.2, roof: false },
    { x: -35, y: 0, z: 17, yaw: Math.PI, roof: false },
    { x: -49, y: 0, z: -34, yaw: -0.4, roof: false },
    { x: -24, y: 0, z: -34, yaw: 2.8, roof: false },
  ]
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    flashes.current.forEach((light, i) => {
      if (!light) return
      const phase = (t + i * 1.13) % 6.2
      light.intensity = phase > 5.92 ? 42 * Math.sin(((phase - 5.92) / 0.28) * Math.PI) : 0
    })
  })
  return <group name="kicc-photo-visitors">
    {visitors.map((visitor, i) => <group key={i} position={[visitor.x, visitor.y, visitor.z]} rotation-y={visitor.yaw}>
      <mesh position={[0, 0.92, 0]} castShadow><capsuleGeometry args={[0.24, 0.72, 4, 8]} /><meshStandardMaterial color={i % 2 ? '#1d4ed8' : '#a33a32'} roughness={0.82} /></mesh>
      <mesh position={[0, 1.58, 0]} castShadow><sphereGeometry args={[0.18, 12, 10]} /><meshStandardMaterial color="#70482f" roughness={0.75} /></mesh>
      <mesh position={[0.28, 1.16, 0.2]} rotation={[0.35, 0, -0.4]}><cylinderGeometry args={[0.055, 0.07, 0.52, 8]} /><meshStandardMaterial color="#70482f" /></mesh>
      <group position={[0.42, 1.38, 0.43]}>
        <mesh><boxGeometry args={[0.12, 0.2, 0.035]} /><meshStandardMaterial color="#111827" /></mesh>
        <mesh position={[0, 0, 0.02]}><planeGeometry args={[0.075, 0.13]} /><meshStandardMaterial color="#67e8f9" emissive="#22d3ee" emissiveIntensity={3.2} /></mesh>
        <pointLight ref={(light) => { if (light) flashes.current[i] = light }} position={[0, 0, 0.12]} color="#dff7ff" intensity={0} distance={visitor.roof ? 11 : 6} />
      </group>
      <mesh position={[-0.19, 0.48, 0]} rotation={[0.08, 0, -0.08]}><cylinderGeometry args={[0.1, 0.12, 0.85, 8]} /><meshStandardMaterial color="#202b42" /></mesh>
      <mesh position={[0.19, 0.48, 0]} rotation={[-0.08, 0, 0.08]}><cylinderGeometry args={[0.1, 0.12, 0.85, 8]} /><meshStandardMaterial color="#202b42" /></mesh>
    </group>)}
  </group>
}

function Roof() {
  return (
    <group position={[1, ROOF_Y, 6]}>
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[0.25, 13.5]} position={[0, -0.25, 0]} />
        {/* A ring of unseen walls, so nobody walks off the tower. */}
        {n(24).map((i) => {
          const a = (i / 24) * Math.PI * 2
          return <CuboidCollider key={i} args={[1.8, 1.5, 0.2]} position={[Math.sin(a) * 13.2, 1.5, Math.cos(a) * 13.2]} rotation={[0, a, 0]} />
        })}
      </RigidBody>
      <mesh position={[0, -0.1, 0]}>
        <cylinderGeometry args={[13.5, 13.5, 0.2, 48]} />
        <meshStandardMaterial color="#9b9a95" />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[8.2, 9, 48]} />
        <meshStandardMaterial color="#f0c419" />
      </mesh>
      {[[-2.6, 0, 1.3, 9], [2.6, 0, 1.3, 9], [0, 0, 4, 1.3]].map(([x = 0, z = 0, w = 1, d = 1]) => <Box key={x} at={[x, 0.03, z]} size={[w, 0.04, d]} colour="#f0c419" />)}
      {n(48).map((i) => {
        const a = (i / 48) * Math.PI * 2
        return (
          <group key={i} position={[Math.sin(a) * 13.3, 0, Math.cos(a) * 13.3]} rotation={[0, a, 0]}>
            <Box at={[0, 0.6, 0]} size={[0.08, 1.2, 0.08]} colour="#dddddd" />
            <Box at={[0, 1.2, 0]} size={[1.75, 0.08, 0.08]} colour="#dddddd" />
          </group>
        )
      })}
      {/* Satellite dishes on the rim, and the lift house. */}
      {[0.9, 2.1, 3.9, 5.3].map((a) => (
        <mesh key={a} position={[Math.sin(a) * 15, 0.3, Math.cos(a) * 15]} rotation={[Math.PI / 3, a, 0, 'YXZ']}>
          <cylinderGeometry args={[1.1, 0.5, 0.25, 20]} />
          <meshStandardMaterial color="#e8e6df" />
        </mesh>
      ))}
      <Box at={[0, 1.4, 11.6]} size={[3, 2.8, 1.4]} colour="#8a7b6a" />
      <Box at={[0, 1.15, 10.86]} size={[1.5, 2.3, 0.08]} colour="#c3c6c9" />
    </group>
  )
}

export function KiccVisit() {
  return (
    <group name="kicc-visit">
      <Courtyard />
      <KiccEntrance />
      <CourtyardFountain />
      <PhotoVisitors />
      <Lobby />
      <Roof />
    </group>
  )
}
