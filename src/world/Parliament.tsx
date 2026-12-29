/** Parliament: clock tower cladding, entrance arch, gate, portico and garden, over the mapped buildings. */
import { useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'

type V = [number, number, number]
const STONE = '#c6a472'
const BRICK = '#9a5b3c'
const DARK = '#2e2a26'
const CONCRETE = '#a98f6c'
const n = (count: number) => Array.from({ length: count }, (_, i) => i)

function Box({ at, size, colour = STONE, tilt = 0 }: { at: V; size: V; colour?: string; tilt?: number }) {
  return (
    <mesh position={at} rotation={[tilt, 0, 0]}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={colour} />
    </mesh>
  )
}

function clockFace() {
  const el = document.createElement('canvas')
  el.width = el.height = 256
  const c = el.getContext('2d')
  if (c) {
    c.fillStyle = '#b48a3c'
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = '#f3efe2'
    c.beginPath()
    c.arc(128, 128, 112, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = c.fillStyle = '#1c1a18'
    c.lineCap = 'round'
    for (const i of n(12)) {
      const a = (i / 12) * Math.PI * 2
      c.lineWidth = 8
      c.beginPath()
      c.moveTo(128 + Math.sin(a) * 86, 128 - Math.cos(a) * 86)
      c.lineTo(128 + Math.sin(a) * 104, 128 - Math.cos(a) * 104)
      c.stroke()
    }
    for (const [x, y, w] of [[75, 98, 10], [170, 70, 6]] as const) {
      c.lineWidth = w
      c.beginPath()
      c.moveTo(128, 128)
      c.lineTo(x, y)
      c.stroke()
    }
  }
  const texture = new CanvasTexture(el)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** The tower. Local +x is the front, facing Parliament Road. */
function Tower() {
  const face = useMemo(clockFace, [])
  return (
    <group>
      <Box at={[0, 20, 0]} size={[7.8, 40, 7.8]} />
      {[0, 1, 2, 3].map((side) => (
        <group key={side} rotation={[0, (side * Math.PI) / 2, 0]}>
          <mesh position={[3.97, 34.5, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[5.6, 5.6]} />
            <meshStandardMaterial map={face} />
          </mesh>
          {side % 2 === 0 ? (
            // Front and back: a brick strip with one window per floor.
            <>
              <Box at={[3.92, 15.5, 0]} size={[0.1, 31, 4.4]} colour={BRICK} />
              {n(9).map((i) => <Box key={i} at={[4, 4 + i * 3, 0]} size={[0.1, 1, 2.2]} colour={DARK} />)}
              {[-2.3, 2.3].map((z) => <Box key={z} at={[4.05, 15.5, z]} size={[0.25, 31, 0.3]} />)}
            </>
          ) : (
            // Sides: rows of three small square windows.
            n(9).map((i) => [-1.4, 0, 1.4].map((z) => <Box key={`${i}:${z}`} at={[3.93, 5 + i * 3, z]} size={[0.1, 0.8, 0.6]} colour={DARK} />))
          )}
        </group>
      ))}
      {/* Open gallery under a flat overhanging roof. */}
      <Box at={[0, 40.2, 0]} size={[9.2, 0.5, 9.2]} />
      {[-3.9, 0, 3.9].map((x) => [-3.9, 0, 3.9].map((z) => (x || z ? <Box key={`${x}:${z}`} at={[x, 41.6, z]} size={[0.35, 2.4, 0.35]} /> : null)))}
      <Box at={[0, 43, 0]} size={[9.4, 0.6, 9.4]} />
      {/* Lattice turret and mast. */}
      {[-1.6, -0.55, 0.55, 1.6].map((x) => [-1.6, -0.55, 0.55, 1.6].map((z) => (Math.abs(x) > 1 || Math.abs(z) > 1 ? <Box key={`${x}:${z}`} at={[x, 46.3, z]} size={[0.25, 6, 0.25]} /> : null)))}
      {[45.2, 47.4, 49.4].map((y) => <Box key={y} at={[0, y, 0]} size={[3.6, 0.3, 3.6]} />)}
      <Box at={[0, 52, 0]} size={[0.15, 5, 0.15]} colour={DARK} />
    </group>
  )
}

/** The two sloping beams that meet over the gate, stone piers, railings, flagpoles and planters. */
function Entrance() {
  return (
    <group position={[28, 0, 0]}>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Box at={[0, 3, s * 11]} size={[1, 6, 1]} colour={CONCRETE} />
          <Box at={[0, 7.75, s * 5.5]} size={[1.1, 1, 11.6]} colour={CONCRETE} tilt={s * 0.313} />
          <Box at={[0, 1.9, s * 6.5]} size={[1.2, 3.8, 3.6]} colour="#7d6f5c" />
          {n(3).map((r) => n(3).map((k) => <Box key={`${r}:${k}`} at={[0.66, 0.8 + r * 1.2, s * 6.5 - 1.1 + k * 1.1]} size={[0.15, 0.85, 0.85]} colour="#968670" />))}
          <Box at={[0, 9, s * 7.5]} size={[0.14, 18, 0.14]} colour="#e4e4e4" />
          <Box at={[1.8, 0.5, s * 9]} size={[1.2, 1, 1.2]} colour="#1f7a4a" />
          <mesh position={[1.8, 1.5, s * 9]}>
            <icosahedronGeometry args={[0.8, 0]} />
            <meshStandardMaterial color="#3f7a35" flatShading />
          </mesh>
        </group>
      ))}
      {n(21).map((i) => <Box key={i} at={[0, 1.6, -4.5 + i * 0.45]} size={[0.08, 3.2, 0.08]} colour={DARK} />)}
      {[0.6, 2.8].map((y) => <Box key={y} at={[0, y, 0]} size={[0.12, 0.12, 9.4]} colour={DARK} />)}
    </group>
  )
}

/** The columned chamber front with a simplified crest. */
function Portico() {
  return (
    <group position={[13, 0, 17]}>
      {[-6, -2, 2, 6].map((z) => <Box key={z} at={[0, 5.5, z]} size={[0.9, 11, 0.9]} colour="#8f877a" />)}
      <Box at={[-1.5, 11.6, 0]} size={[5, 1.4, 14]} />
      <Box at={[-3.6, 5.5, 0]} size={[0.6, 11, 13]} colour="#5e3328" />
      <Box at={[0.6, 8, 0]} size={[0.2, 1.8, 1.4]} colour="#1b6b3a" />
      {[-1.3, 1.3].map((z) => <Box key={z} at={[0.6, 8.1, z]} size={[0.2, 1.7, 0.7]} colour="#d6a92c" />)}
      {n(4).map((i) => <Box key={i} at={[2.5 - i * 0.5, 0.15 + i * 0.3, 0]} size={[0.6, 0.3, 13]} colour="#b7ab99" />)}
    </group>
  )
}

/** Palms, spiky agaves and a long pool. */
function Garden() {
  return (
    <group position={[15, 0, -14]}>
      <Box at={[0, 0.2, 0]} size={[5, 0.4, 11]} colour="#c9c1b0" />
      <Box at={[0, 0.45, 0]} size={[4.2, 0.12, 10.2]} colour="#3f86a8" />
      {[-9, 8].map((z) => (
        <group key={z} position={[0, 0, z]}>
          <mesh position={[0, 4.5, 0]}>
            <cylinderGeometry args={[0.25, 0.4, 9, 8]} />
            <meshStandardMaterial color="#8a6a4a" />
          </mesh>
          {n(8).map((i) => (
            <group key={i} position={[0, 9, 0]} rotation={[0, (i * Math.PI) / 4, 0]}>
              <Box at={[0, -0.2, 1.6]} size={[0.6, 0.08, 3.4]} colour="#3f7a35" tilt={0.3} />
            </group>
          ))}
        </group>
      ))}
      {[-7, -3.5, 3.5, 7].map((z) => (
        <mesh key={z} position={[4, 0.7, z]}>
          <coneGeometry args={[0.9, 1.4, 7, 1, true]} />
          <meshStandardMaterial color="#9db04a" flatShading />
        </mesh>
      ))}
    </group>
  )
}

export function Parliament() {
  // Position and angle of the mapped clock tower.
  return (
    <group name="parliament-details" position={[-304.9, 0, 139.3]} rotation={[0, 0.433, 0]}>
      <Tower />
      <Entrance />
      <Portico />
      <Garden />
    </group>
  )
}
