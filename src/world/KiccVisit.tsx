/** Visiting KICC: courtyard, ground lobby, lift and rooftop helipad. Press E (or tap) at a door. */
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import { useEffect, useMemo, useRef } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'

type V = [number, number, number]
const n = (count: number) => Array.from({ length: count }, (_, i) => i)
/** The lobby is built high above the tower, closed in, so it reads as indoors. */
const HALL_Y = 320
const ROOF_Y = 105.9

interface Spot { at: V; to: V; yaw: number; label: string; ride?: boolean }
const SPOTS: Spot[] = [
  { at: [-19, 0, 6], to: [-8, HALL_Y, 6], yaw: -Math.PI / 2, label: 'Enter KICC' },
  { at: [-11, HALL_Y, 6], to: [-22, 0, 6], yaw: Math.PI / 2, label: 'Exit to the courtyard' },
  { at: [13, HALL_Y, 6], to: [1, ROOF_Y, 12], yaw: Math.PI, label: 'Lift to the helipad', ride: true },
  { at: [1, ROOF_Y, 15], to: [10, HALL_Y, 6], yaw: Math.PI / 2, label: 'Lift to the lobby', ride: true },
]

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
function In({ at, size, colour }: { at: V; size: V; colour: string }) {
  return (
    <mesh position={at}>
      <boxGeometry args={size} />
      <meshBasicMaterial color={colour} />
    </mesh>
  )
}

/** Travel between the spots, with a floor counter for the lift. */
function Doors() {
  const state = useRef({ near: undefined as Spot | undefined, busy: false })
  const ui = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const button = document.createElement('button')
    button.style.cssText = 'position:fixed;left:50%;bottom:24%;transform:translateX(-50%);z-index:20;padding:12px 20px;border:0;border-radius:10px;font:600 17px system-ui;color:#fff;background:rgba(0,0,0,0.7);display:none'
    document.body.appendChild(button)
    ui.current = button
    let timer: number | undefined
    const arrive = (s: Spot) => {
      const [x, y, z] = s.to
      runtime.camera.yaw = s.yaw
      runtime.camera.pitch = 0.15
      runtime.teleport = { x, y: y + 0.1, z, yaw: s.yaw, onTop: false }
      state.current.busy = false
    }
    const go = () => {
      const s = state.current.near
      if (!s || state.current.busy) return
      button.blur()
      state.current.busy = true
      if (!s.ride) return arrive(s)
      const up = s.to[1] === ROOF_Y
      let step = 0
      timer = window.setInterval(() => {
        step++
        const floor = Math.round((step / 20) * 27)
        button.textContent = `${up ? '▲' : '▼'}  Floor ${up ? floor : 27 - floor}`
        if (step >= 20) {
          window.clearInterval(timer)
          arrive(s)
        }
      }, 150)
    }
    const key = (e: KeyboardEvent) => {
      if (e.code === 'KeyE' && !e.repeat) go()
    }
    button.addEventListener('click', go)
    window.addEventListener('keydown', key)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('keydown', key)
      button.remove()
    }
  }, [])

  useFrame(() => {
    const button = ui.current
    if (!button || state.current.busy) {
      if (button) button.style.display = 'block'
      return
    }
    const p = runtime.player
    const free = runtime.driving < 0 && !runtime.ride && useGame.getState().phase === 'playing'
    const near = free ? SPOTS.find((s) => Math.hypot(p.x - s.at[0], p.z - s.at[2]) < 2.6 && Math.abs(p.y - s.at[1]) < 3) : undefined
    state.current.near = near
    button.style.display = near ? 'block' : 'none'
    if (near) button.textContent = useGame.getState().touch ? near.label : `E  ·  ${near.label}`
  })
  return null
}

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
      {[4.9, 7.1].map((z) => <Box key={z} at={[-17.2, 1.6, z]} size={[0.2, 3.2, 2]} colour="#26343c" />)}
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

function Lobby() {
  const banners = useMemo(() => ['KARIBU', 'WELCOME', 'BIENVENUE'].map((t) => words(t, '#5b2a7a', '#ffffff')), [])
  const lift = useMemo(() => words('LIFT  ·  FLOOR 27', '#d9b84a', '#1a1a1a'), [])
  return (
    <group position={[1, HALL_Y, 6]}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[14, 0.5, 9]} position={[0, -0.5, 0]} />
        <CuboidCollider args={[14, 0.3, 9]} position={[0, 6.3, 0]} />
        {[-13.5, 13.5].map((x) => <CuboidCollider key={x} args={[0.3, 3, 9]} position={[x, 3, 0]} />)}
        {[-8.5, 8.5].map((z) => <CuboidCollider key={z} args={[14, 3, 0.3]} position={[0, 3, z]} />)}
      </RigidBody>
      {/* Tiled floor, red carpet, walls and the slatted timber ceiling. */}
      <In at={[0, -0.1, 0]} size={[27, 0.2, 17]} colour="#8a4a30" />
      <In at={[0, 0.01, 0]} size={[26, 0.02, 3.4]} colour="#c0121e" />
      {[-13.3, 13.3].map((x) => <In key={x} at={[x, 3, 0]} size={[0.2, 6, 17]} colour="#a89c86" />)}
      {[-8.3, 8.3].map((z) => <In key={z} at={[0, 3, z]} size={[27, 6, 0.2]} colour="#b5aa94" />)}
      <In at={[0, 6.1, 0]} size={[27, 0.2, 17]} colour="#4a2a14" />
      {n(34).map((i) => <In key={i} at={[-13 + i * 0.8, 5.85, 0]} size={[0.3, 0.2, 16.6]} colour={i % 2 ? '#b9772f' : '#96591f'} />)}
      {[-4.5, 4.5].map((z) => <In key={z} at={[0, 5.5, z]} size={[27, 0.6, 0.7]} colour="#77706a" />)}
      {/* Columns and potted plants. */}
      {[-6, 4].map((x) => [-4.5, 4.5].map((z) => (
        <group key={`${x}:${z}`}>
          <In at={[x, 3, z]} size={[0.9, 6, 0.9]} colour="#6f655a" />
          <In at={[x + 1, 0.35, z]} size={[0.7, 0.7, 0.7]} colour="#b0643a" />
          <In at={[x + 1, 1.1, z]} size={[0.9, 0.9, 0.9]} colour="#2f6b33" />
        </group>
      )))}
      {banners.map((map, i) => (
        <mesh key={i} position={[-6 + i * 5.5, 4.6, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[7, 0.9]} />
          <meshBasicMaterial map={map} side={2} />
        </mesh>
      ))}
      {/* Two steel lift doors with stone surrounds and a call panel. */}
      {[-2.4, 2.4].map((z) => (
        <group key={z}>
          <In at={[13.1, 1.7, z]} size={[0.2, 3.4, 2.8]} colour="#2b2b2e" />
          {[-0.56, 0.56].map((dz) => <In key={dz} at={[12.97, 1.55, z + dz]} size={[0.1, 3.05, 1.08]} colour="#c3c6c9" />)}
        </group>
      ))}
      <In at={[13.0, 1.4, 0]} size={[0.15, 0.6, 0.3]} colour="#1b1b1d" />
      <mesh position={[13.05, 4, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[6, 0.8]} />
        <meshBasicMaterial map={lift} />
      </mesh>
      {/* The way out. */}
      {[-1.1, 1.1].map((z) => <In key={z} at={[-13.1, 1.7, z]} size={[0.15, 3.4, 2]} colour="#bfe0f2" />)}
      {/* Reception desk. */}
      <In at={[0, 0.6, -6.6]} size={[6, 1.2, 1]} colour="#4a2416" />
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
      <Doors />
      <Courtyard />
      <Lobby />
      <Roof />
    </group>
  )
}
