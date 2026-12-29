/** KICC courtyard and rooftop retained around the replacement animated lift. */
import { useMemo } from 'react'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import { CanvasTexture, DoubleSide, SRGBColorSpace } from 'three'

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
      {/* The seated statue of Jomo Kenyatta on its tall plinth, in simple form. */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[1.7, 4, 1.7]} position={[-42, 4, 6]} />
      </RigidBody>
      <Box at={[-42, 3.5, 6]} size={[3.4, 7, 3.4]} colour="#8f877b" />
      <Box at={[-42.3, 7.6, 6]} size={[1.8, 1.2, 1.8]} colour="#2e2a27" />
      <Box at={[-42.6, 8.9, 6]} size={[1, 1.8, 1.5]} colour="#2e2a27" />
      <Box at={[-41.3, 7.5, 6]} size={[1.4, 0.6, 1.3]} colour="#2e2a27" />
      <mesh position={[-42.5, 10.3, 6]}>
        <sphereGeometry args={[0.55, 12, 10]} />
        <meshStandardMaterial color="#2e2a27" />
      </mesh>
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

/** Walkable ground-floor foyer joined to the courtyard doors and the existing lift. */
function Lobby() {
  const radius = 14.5
  const segments = 36
  const wallAngles = n(segments).map((i) => (i / segments) * Math.PI * 2)
    .filter((angle) => Math.abs(Math.atan2(Math.sin(angle - Math.PI), Math.cos(angle - Math.PI))) > 0.48)
  return (
    <group position={[1, 0, 6]} name="kicc-ground-floor-lobby">
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[0.04, radius]} position={[0, 0.04, 0]} />
        {wallAngles.map((angle) => (
          <CuboidCollider key={angle} args={[0.16, 4.8, (2 * Math.PI * radius / segments) * 0.58]}
            position={[Math.cos(angle) * radius, 4.8, Math.sin(angle) * radius]} rotation={[0, -angle, 0]} />
        ))}
        {/* Entry corridor joins the doors at x=-17.2 to the open west side of the foyer. */}
        <CuboidCollider args={[4.2, 0.04, 3.2]} position={[-18.2, 0.04, 0]} />
        {[-3.2, 3.2].map((z) => <CuboidCollider key={z} args={[4.2, 1.8, 0.16]} position={[-18.2, 1.8, z]} />)}
      </RigidBody>
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[radius, radius, 0.08, 48]} />
        <meshStandardMaterial color="#d2c7b4" roughness={0.78} />
      </mesh>
      <mesh position={[-18.2, 0.04, 0]}>
        <boxGeometry args={[8.4, 0.08, 6.4]} />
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
      <Lobby />
      <Roof />
    </group>
  )
}
