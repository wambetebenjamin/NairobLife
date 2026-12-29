/** A small, flyable AW139 on the KICC roof; movement remains inside the game world. */
import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Group, MeshStandardMaterial, PointLight, Vector3 } from 'three'
import { useGame } from '../state/gameStore'
import { input } from '../input/input'
import { runtime } from '../state/runtime'

const PAD: [number, number, number] = [1, 105.9, 6]
const WORLD_ORIGIN = new Vector3(0, 0, 0)

export function KiccAirwing() {
  const heli = useRef<Group>(null)
  const rotor = useRef<Group>(null)
  const tailRotor = useRef<Group>(null)
  const beacon = useRef<PointLight>(null)
  const floodlight = useRef<PointLight>(null)
  const velocity = useRef(new Vector3())
  const held = useRef(new Set<string>())
  const [flying, setFlying] = useState(false)
  const [police, setPolice] = useState(true)
  const [rotors, setRotors] = useState(true)
  const bodyMaterial = useMemo(() => new MeshStandardMaterial({ color: '#f3f4f6', metalness: 0.45, roughness: 0.3 }), [])
  const darkMaterial = useMemo(() => new MeshStandardMaterial({ color: '#183456', metalness: 0.35, roughness: 0.34 }), [])
  const rotorMaterial = useMemo(() => new MeshStandardMaterial({ color: '#202b39', metalness: 0.5, roughness: 0.4 }), [])

  useEffect(() => () => {
    bodyMaterial.dispose()
    darkMaterial.dispose()
    rotorMaterial.dispose()
    runtime.flight = false
  }, [bodyMaterial, darkMaterial, rotorMaterial])

  const land = useCallback(() => {
    const craft = heli.current
    if (!craft) return
    const atRoof = Math.abs(craft.position.y - PAD[1]) < 0.65 && Math.hypot(craft.position.x - PAD[0], craft.position.z - PAD[2]) < 14
    const onPad = atRoof || craft.position.y < 0.7
    if (!onPad || velocity.current.length() >= 1.5) return
    const pos = craft.getWorldPosition(new Vector3())
    runtime.flight = false
    runtime.camera.yaw = craft.rotation.y
    runtime.camera.pitch = 0.15
    runtime.teleport = { x: pos.x, y: pos.y, z: pos.z, yaw: craft.rotation.y, onTop: false }
    setFlying(false)
  }, [])

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      if (flying && ['w', 'a', 's', 'd', ' ', 'shift'].includes(key)) event.preventDefault()
      held.current.add(key)
      if (event.repeat) return
      if (key === 'r') setRotors((value) => !value)
      if (key === 'p') setPolice((value) => !value)
      if (key === 'x' && flying) land()
    }
    const up = (event: KeyboardEvent) => held.current.delete(event.key.toLowerCase())
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [flying, land])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const craft = heli.current
    const night = Math.max(0, Math.min(1, runtime.night))
    if (beacon.current) beacon.current.intensity = night * 3
    if (floodlight.current) floodlight.current.intensity = night * 55
    if (rotor.current && rotors) rotor.current.rotation.y += dt * (flying ? 24 : 18)
    if (tailRotor.current && rotors) tailRotor.current.rotation.x += dt * (flying ? 38 : 28)
    if (!craft || !flying || useGame.getState().phase !== 'playing') return

    const axes = rotors ? input.move() : { x: 0, y: 0 }
    const forward = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), craft.rotation.y)
    craft.rotation.y -= axes.x * dt * 1.25
    const thrust = axes.y >= 0 ? 17 : 9.5
    velocity.current.addScaledVector(forward, axes.y * thrust * dt)
    if (rotors && input.jumpHeld()) velocity.current.y += 12 * dt
    else if (!rotors) velocity.current.y -= 5 * dt
    if (rotors && input.sprint()) velocity.current.y -= 12 * dt
    velocity.current.multiplyScalar(Math.pow(0.3, dt))
    craft.position.addScaledVector(velocity.current, dt)
    craft.position.y = Math.max(0.25, craft.position.y)
    craft.rotation.x += ((axes.y > 0 ? 0.12 : axes.y < 0 ? -0.1 : 0) - craft.rotation.x) * dt * 4
    craft.rotation.z += ((-axes.x * 0.12) - craft.rotation.z) * dt * 4

    const position = craft.getWorldPosition(WORLD_ORIGIN)
    runtime.player.x = position.x
    runtime.player.y = position.y
    runtime.player.z = position.z
    runtime.player.yaw = craft.rotation.y
    runtime.player.speed = velocity.current.length()
    runtime.camera.yaw = craft.rotation.y
    runtime.camera.pitch = 0.12 + Math.max(-0.18, Math.min(0.18, craft.rotation.x))
  })

  const start = (event: { stopPropagation: () => void }) => {
    event.stopPropagation()
    if (flying || runtime.driving >= 0 || runtime.ride || runtime.flight || useGame.getState().phase !== 'playing') return
    const player = runtime.player
    if (Math.hypot(player.x - PAD[0], player.z - PAD[2]) > 4 || Math.abs(player.y - PAD[1]) > 4) return
    if (heli.current) {
      heli.current.position.set(PAD[0], PAD[1], PAD[2])
      heli.current.rotation.set(0, Math.PI / 5, 0)
    }
    velocity.current.set(0, 0, 0)
    runtime.flight = true
    setRotors(true)
    setFlying(true)
  }

  return (
    <>
    <group ref={heli} position={PAD} rotation-y={Math.PI / 5} name="kicc-aw139" onClick={start}>
      <mesh position={[0, 1.25, 0]} castShadow material={police ? bodyMaterial : darkMaterial}>
        <boxGeometry args={[2.1, 1.5, 4.2]} />
      </mesh>
      <mesh position={[0, 1.2, 2.25]} rotation-x={Math.PI / 2} material={police ? darkMaterial : bodyMaterial}>
        <coneGeometry args={[0.95, 1.6, 18]} />
      </mesh>
      <mesh position={[0, 1.5, 1.95]} material={darkMaterial}><boxGeometry args={[1.75, 0.75, 1.25]} /></mesh>
      <mesh position={[0, 1.65, -3.8]} rotation-x={Math.PI / 2} material={police ? bodyMaterial : darkMaterial}>
        <cylinderGeometry args={[0.24, 0.48, 4.4, 12]} />
      </mesh>
      <mesh position={[0, 2.3, -5.8]} material={police ? darkMaterial : bodyMaterial}><boxGeometry args={[0.16, 1.4, 0.7]} /></mesh>
      <mesh position={[0, 1.55, 0.1]} material={police ? darkMaterial : bodyMaterial}><boxGeometry args={[2.12, 0.16, 4.25]} /></mesh>
      <group ref={rotor} position={[0, 2.55, 0]}>
        <mesh material={darkMaterial}><cylinderGeometry args={[0.22, 0.22, 0.28, 12]} /></mesh>
        {Array.from({ length: 5 }, (_, i) => (
          <mesh key={i} rotation-y={(i / 5) * Math.PI * 2} position={[1.55, 0.08, 0]} material={rotorMaterial}>
            <boxGeometry args={[3.1, 0.045, 0.24]} />
          </mesh>
        ))}
      </group>
      <group ref={tailRotor} position={[0.2, 2.15, -5.85]}>
        {[0, Math.PI / 2].map((angle) => <mesh key={angle} rotation-z={angle} material={rotorMaterial}><boxGeometry args={[0.08, 1.55, 0.15]} /></mesh>)}
      </group>
      <mesh position={[-1.15, 0.48, -0.35]} material={darkMaterial}><boxGeometry args={[0.18, 0.65, 1.15]} /></mesh>
      <mesh position={[1.15, 0.48, -0.35]} material={darkMaterial}><boxGeometry args={[0.18, 0.65, 1.15]} /></mesh>
      <pointLight ref={beacon} position={[0, 3.4, -6]} color="#ef4444" intensity={0} distance={15} />
      <pointLight ref={floodlight} position={[0, 3.2, 0]} color="#38bdf8" intensity={0} distance={20} />
      <mesh position={[0, 0.02, 0]} onClick={start}>
        <boxGeometry args={[3, 0.1, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {!flying && <Html position={[0, 4.2, 0]} distanceFactor={16} center><div style={{ padding: '5px 8px', borderRadius: 6, color: 'white', background: 'rgba(0,0,0,.65)', font: '600 12px system-ui', whiteSpace: 'nowrap' }}>KICC AW139 · click to fly</div></Html>}
    </group>
    {flying && (
      <Html fullscreen>
        <div style={{ position: 'fixed', left: '50%', bottom: '22%', transform: 'translateX(-50%)', padding: '10px 14px', borderRadius: 10, background: 'rgba(0,0,0,.7)', color: 'white', font: '600 14px system-ui', pointerEvents: 'auto', whiteSpace: 'nowrap' }}>
          WASD fly · Space / Shift climb · R rotors · P livery · land then X
          <button type="button" onClick={land} style={{ marginLeft: 12, padding: '5px 10px', border: 0, borderRadius: 6, cursor: 'pointer' }}>Land</button>
        </div>
      </Html>
    )}
    </>
  )
}
