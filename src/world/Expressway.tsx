/** Nairobi Expressway extras laid on the mapped route: lamps, pier caps, flags, signs and toll plazas. */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { CanvasTexture, Object3D, SRGBColorSpace, type InstancedMesh } from 'three'
import type { ZoneRoad } from './zone/format'

type V = [number, number, number]
interface Spot { x: number; y: number; z: number; yaw: number }
const n = (count: number) => Array.from({ length: count }, (_, i) => i)

/** Points every `gap` metres along the expressway. Local +z runs along the road, +x to its left. */
function walk(roads: ZoneRoad[], q: number, gap: number, keep: (y: number) => boolean): Spot[] {
  const out: Spot[] = []
  for (const road of roads) {
    if (road.n !== 'Nairobi Expressway') continue
    let next = gap / 2
    let done = 0
    for (let i = 0; i + 1 < road.p.length / 2; i++) {
      const ax = road.p[i * 2]! / q, az = road.p[i * 2 + 1]! / q
      const dx = road.p[i * 2 + 2]! / q - ax, dz = road.p[i * 2 + 3]! / q - az
      const length = Math.hypot(dx, dz)
      for (; length > 0.1 && next <= done + length; next += gap) {
        const t = (next - done) / length
        const h0 = (road.e?.[i] ?? 0) / q, h1 = (road.e?.[i + 1] ?? 0) / q
        const y = h0 + (h1 - h0) * t
        if (keep(y)) out.push({ x: ax + dx * t, y, z: az + dz * t, yaw: Math.atan2(dx, dz) })
      }
      done += length
    }
  }
  return out
}

/** One box repeated at every spot, drawn in a single call. */
function Many({ spots, at, size, colour, glow = false }: { spots: Spot[]; at: V; size: V; colour: string; glow?: boolean }) {
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const o = new Object3D()
    spots.forEach((s, i) => {
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw)
      o.position.set(s.x + at[0] * cos + at[2] * sin, s.y + at[1], s.z - at[0] * sin + at[2] * cos)
      o.rotation.set(0, s.yaw, 0)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }, [spots, at])
  return (
    <instancedMesh key={spots.length} ref={mesh} args={[undefined, undefined, spots.length]}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={colour} emissive={glow ? colour : '#000000'} emissiveIntensity={glow ? 0.6 : 0} />
    </instancedMesh>
  )
}

function Words({ text, size, at, back, ink }: { text: string; size: [number, number]; at: V; back: string; ink: string }) {
  const map = useMemo(() => {
    const el = document.createElement('canvas')
    el.width = 1024
    el.height = Math.round((1024 * size[1]) / size[0])
    const c = el.getContext('2d')
    if (c) {
      c.fillStyle = back
      c.fillRect(0, 0, el.width, el.height)
      c.fillStyle = ink
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = `bold ${el.height * 0.62}px sans-serif`
      c.fillText(text, 512, el.height / 2, 990)
    }
    const texture = new CanvasTexture(el)
    texture.colorSpace = SRGBColorSpace
    return texture
  }, [text, size, back, ink])
  return (
    <group position={at}>
      {[0, Math.PI].map((turn) => (
        <mesh key={turn} rotation={[0, turn, 0]} position={[0, 0, turn ? -0.06 : 0.06]}>
          <planeGeometry args={size} />
          <meshStandardMaterial map={map} />
        </mesh>
      ))}
    </group>
  )
}

function Box({ at, size, colour, roll = 0 }: { at: V; size: V; colour: string; roll?: number }) {
  return (
    <mesh position={at} rotation={[0, 0, roll]}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={colour} />
    </mesh>
  )
}

/** A toll plaza across one carriageway: roof, columns, booths, striped islands, ETC lights. */
function Toll({ spot, name, gabled }: { spot: Spot; name: string; gabled: boolean }) {
  const posts = [-10, -5, 5, 10]
  return (
    <group position={[spot.x, spot.y, spot.z]} rotation={[0, spot.yaw, 0]}>
      {/* Widens a raised deck, so the outer booths do not hang in the air. */}
      {spot.y > 1 && <Box at={[0, -0.45, 0]} size={[23, 0.8, 9]} colour="#a9a79f" />}
      <Box at={[0, 6.4, 0]} size={[23, 0.6, 8]} colour={gabled ? '#cdbf98' : '#e9e7e0'} />
      {gabled ? (
        <>
          {[-1, 1].map((s) => <Box key={s} at={[s * 5.8, 9.3, 0]} size={[12, 0.5, 8.4]} colour="#cdbf98" roll={-s * 0.2} />)}
          {n(29).map((i) => <Box key={i} at={[-9.8 + i * 0.7, 7.6, 0]} size={[0.14, 2, 0.14]} colour="#a8946a" />)}
        </>
      ) : (
        [-1, 1].map((s) => <Box key={s} at={[s * 6.2, 7.8, 0]} size={[10, 0.5, 7.6]} colour="#e9e7e0" roll={s * 0.14} />)
      )}
      <Words text={name} size={[11, 1.4]} at={[0, 7.4, -4.3]} back={gabled ? '#cdbf98' : '#14233f'} ink={gabled ? '#b0182a' : '#ffffff'} />
      {[-2.5, 2.5].map((x) => <Words key={x} text="ETC ↓" size={[2.2, 0.8]} at={[x, 5.6, -4.1]} back="#101510" ink="#3cff6a" />)}
      {posts.map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Box at={[0, 3.2, 0]} size={[0.6, 6.4, 0.6]} colour={gabled ? '#d8cca8' : '#3d5a66'} />
          <Box at={[0, 1.4, 1.2]} size={[1.2, 2.4, 1.6]} colour="#d9662a" />
          <Box at={[0, 0.2, 0]} size={[1.6, 0.4, 7]} colour="#e8c020" />
          {n(4).map((i) => <Box key={i} at={[-0.6 + i * 0.4, 0.75, -3]} size={[0.18, 0.7, 0.9]} colour={i % 2 ? '#e8c020' : '#1b1b1b'} />)}
        </group>
      ))}
    </group>
  )
}

export function Expressway({ roads, q }: { roads: ZoneRoad[]; q: number }) {
  const spots = useMemo(() => {
    const deck = (y: number) => y > 6
    const ground = walk(roads, q, 25, (y) => y < 0.5).filter((s) => s.x < -900 && s.z < -950)
    const signs = walk(roads, q, 450, deck)
    return {
      lamps: walk(roads, q, 35, deck),
      caps: walk(roads, q, 40, deck),
      flags: walk(roads, q, 90, deck),
      signs,
      westlands: ground[Math.floor(ground.length / 2)],
      jkia: walk(roads, q, 40, deck).filter((s) => s.z > 650)[0],
    }
  }, [roads, q])

  return (
    <group name="expressway-details">
      <Many spots={spots.lamps} at={[3.7, 4, 0]} size={[0.18, 8, 0.18]} colour="#c8ccd0" />
      <Many spots={spots.lamps} at={[2.9, 8, 0]} size={[1.7, 0.12, 0.12]} colour="#c8ccd0" />
      <Many spots={spots.lamps} at={[2.1, 7.9, 0]} size={[0.6, 0.18, 0.3]} colour="#fff1c4" glow />
      <Many spots={spots.caps} at={[0, -1.3, 0]} size={[8.4, 1.1, 1.8]} colour="#a9a79f" />
      <Many spots={spots.flags} at={[-3.9, 2.2, 0]} size={[0.08, 2.6, 0.08]} colour="#d8d8d8" />
      {['#111111', '#bb0a1e', '#006b3f'].map((colour, i) => (
        <Many key={colour} spots={spots.flags} at={[-3.3, 3.3 - i * 0.28, 0]} size={[1.2, 0.26, 0.05]} colour={colour} />
      ))}
      {spots.signs.map((s, i) => (
        <group key={i} position={[s.x, s.y, s.z]} rotation={[0, s.yaw, 0]}>
          {[-3.8, 3.8].map((x) => <Box key={x} at={[x, 3, 0]} size={[0.25, 6, 0.25]} colour="#8d9398" />)}
          <Words text={i % 2 ? 'JKIA  ↑' : 'Westlands  ↑'} size={[7.6, 1.6]} at={[0, 6, 0]} back="#0b6b3a" ink="#ffffff" />
          <Words text="Be courteous to other road users" size={[7.6, 0.8]} at={[0, -1.1, 0]} back="#f2c80f" ink="#111111" />
        </group>
      ))}
      {spots.westlands && <Toll spot={spots.westlands} name="NAIROBI EXPRESSWAY · WESTLANDS" gabled={false} />}
      {spots.jkia && <Toll spot={spots.jkia} name="JKIA" gabled />}
    </group>
  )
}
