/** Detailed EC130 5Y-TXM, replacing the earlier generic KICC helicopter. */
import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CanvasTexture, Group, MeshPhysicalMaterial, MeshStandardMaterial, PointLight, SRGBColorSpace, Vector3 } from 'three'
import { input } from '../input/input'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'

const HOME: [number, number, number] = [1, 105.9, 6]

function makeRegistration(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 240
  const context = canvas.getContext('2d')!
  context.fillStyle = '#f8fafc'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.save()
  context.translate(120, 103)
  context.strokeStyle = '#dc2626'
  context.lineWidth = 8
  context.beginPath()
  context.ellipse(0, 0, 50, 17, -0.2, 0, Math.PI * 2)
  context.stroke()
  context.strokeStyle = '#1e3a8a'
  context.lineWidth = 6
  context.beginPath()
  context.moveTo(0, -42)
  context.lineTo(0, 42)
  context.stroke()
  context.restore()
  context.textAlign = 'center'
  context.fillStyle = '#1e3a8a'
  context.font = 'bold 22px sans-serif'
  context.fillText('EXCLUSIVE', 120, 177)
  context.fillStyle = '#dc2626'
  context.font = 'bold 17px sans-serif'
  context.fillText('AIR SERVICES', 120, 202)
  context.textAlign = 'left'
  context.fillStyle = '#0f172a'
  context.font = 'bold 84px Arial, sans-serif'
  context.fillText('5Y-TXM', 230, 145)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function Eurocopter5YTXM() {
  const craft = useRef<Group>(null)
  const mainRotor = useRef<Group>(null)
  const fenestron = useRef<Group>(null)
  const strobe = useRef<PointLight>(null)
  const velocity = useRef(new Vector3())
  const [flying, setFlying] = useState(false)
  const [rotors, setRotors] = useState(true)

  const decal = useMemo(makeRegistration, [])
  const mats = useMemo(() => ({
    white: new MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.24, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 }),
    black: new MeshPhysicalMaterial({ color: '#090d14', roughness: 0.2, metalness: 0.62, clearcoat: 1, clearcoatRoughness: 0.08 }),
    gold: new MeshPhysicalMaterial({ color: '#ad8b49', roughness: 0.28, metalness: 0.82, clearcoat: 1, clearcoatRoughness: 0.08 }),
    decal: new MeshPhysicalMaterial({ map: decal, roughness: 0.24, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08 }),
    glass: new MeshStandardMaterial({ color: '#111b29', roughness: 0.1, metalness: 0.7, transparent: true, opacity: 0.84 }),
    cabin: new MeshStandardMaterial({ color: '#48505a', roughness: 0.75 }),
    exhaust: new MeshStandardMaterial({ color: '#786047', roughness: 0.34, metalness: 0.86 }),
    rotor: new MeshStandardMaterial({ color: '#29313c', roughness: 0.42, metalness: 0.52 }),
    fan: new MeshStandardMaterial({ color: '#bac4cf', roughness: 0.3, metalness: 0.86 }),
  }), [decal])

  useEffect(() => () => {
    decal.dispose()
    for (const material of Object.values(mats)) material.dispose()
    runtime.flight = false
  }, [decal, mats])

  const onPad = useCallback(() => {
    const position = craft.current?.position
    return !!position && Math.abs(position.y - HOME[1]) < 0.8 && Math.hypot(position.x - HOME[0], position.z - HOME[2]) < 14
  }, [])
  const canBoard = useCallback(() => {
    const p = runtime.player
    return runtime.driving < 0 && !runtime.ride && !runtime.flight && useGame.getState().phase === 'playing' &&
      Math.hypot(p.x - HOME[0], p.z - HOME[2]) < 8 && Math.abs(p.y - HOME[1]) < 5
  }, [])
  const land = useCallback(() => {
    const vehicle = craft.current
    if (!vehicle || velocity.current.length() >= 1.5) return
    if (!onPad() && vehicle.position.y > 1) return
    const p = vehicle.position
    runtime.flight = false
    runtime.camera.yaw = vehicle.rotation.y
    runtime.camera.pitch = 0.15
    runtime.teleport = { x: p.x, y: p.y, z: p.z, yaw: vehicle.rotation.y, onTop: false }
    setFlying(false)
  }, [onPad])

  const start = useCallback((event?: { stopPropagation: () => void }) => {
    event?.stopPropagation()
    if (flying || !canBoard() || !craft.current) return
    craft.current.position.set(...HOME)
    craft.current.rotation.set(0, Math.PI / 5, 0)
    velocity.current.set(0, 0, 0)
    runtime.flight = true
    setRotors(true)
    setFlying(true)
  }, [canBoard, flying])

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.code === 'KeyF' && !event.repeat && (flying || canBoard())) {
        event.preventDefault()
        event.stopImmediatePropagation()
        if (flying) land()
        else start()
      } else if (!event.repeat && event.code === 'KeyR' && (flying || canBoard())) {
        setRotors((value) => !value)
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [canBoard, flying, land, start])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    if (mainRotor.current && rotors) mainRotor.current.rotation.y -= dt * (flying ? 26 : 19)
    if (fenestron.current && rotors) fenestron.current.rotation.x += dt * (flying ? 52 : 38)
    if (strobe.current) strobe.current.intensity = Math.sin(state.clock.elapsedTime * 11) > 0.75 ? 3.2 : 0
    const vehicle = craft.current
    if (!vehicle || !flying || useGame.getState().phase !== 'playing') return

    const axes = rotors ? input.move() : { x: 0, y: 0 }
    vehicle.rotation.y -= axes.x * dt * 1.45
    const forward = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), vehicle.rotation.y)
    velocity.current.addScaledVector(forward, axes.y * (axes.y < 0 ? 9 : 16) * dt)
    if (rotors && input.jumpHeld()) velocity.current.y += 11 * dt
    if (rotors && input.sprint()) velocity.current.y -= 11 * dt
    if (!rotors) velocity.current.y -= 5 * dt
    velocity.current.multiplyScalar(Math.pow(0.3, dt))
    vehicle.position.addScaledVector(velocity.current, dt)
    vehicle.position.y = Math.max(0.25, vehicle.position.y)
    vehicle.rotation.x += ((axes.y > 0 ? 0.14 : axes.y < 0 ? -0.1 : 0) - vehicle.rotation.x) * dt * 4
    vehicle.rotation.z += (-axes.x * 0.13 - vehicle.rotation.z) * dt * 4

    runtime.player.x = vehicle.position.x
    runtime.player.y = vehicle.position.y
    runtime.player.z = vehicle.position.z
    runtime.player.yaw = vehicle.rotation.y
    runtime.player.speed = velocity.current.length()
    runtime.camera.yaw = vehicle.rotation.y
    runtime.camera.pitch = 0.12 + Math.max(-0.15, Math.min(0.15, vehicle.rotation.x))
  })

  return (
    <>
      <group ref={craft} position={HOME} rotation-y={Math.PI / 5} name="Eurocopter_EC130_5Y_TXM" onClick={start}>
        {/* EC130 landing skids, cross braces, steps and rear guards. */}
        <group position={[0, 0.42, 0.2]}>
          {[-1.08, 1.08].map((x) => <mesh key={`skid-${x}`} position={[x, -0.34, 0.1]} rotation={[Math.PI / 2, 0, 0]} material={mats.black}><cylinderGeometry args={[0.065, 0.065, 4.2, 12]} /></mesh>)}
          {[-1.08, 1.08].map((x) => <mesh key={`tip-${x}`} position={[x, -0.18, 2.35]} rotation={[-0.65, 0, 0]} material={mats.black}><cylinderGeometry args={[0.06, 0.065, 0.65, 10]} /></mesh>)}
          {[-0.95, 1.15].map((z) => <mesh key={`cross-${z}`} position={[0, 0.02, z]} rotation={[0, 0, Math.PI / 2]} material={mats.black}><cylinderGeometry args={[0.055, 0.055, 2.16, 12]} /></mesh>)}
          {[-1.08, 1.08].flatMap((x) => [1.15, -0.95].map((z) => <mesh key={`${x}:${z}`} position={[x, -0.16, z]} material={mats.black}><cylinderGeometry args={[0.05, 0.055, 0.42, 10]} /></mesh>))}
          {[-1.24, 1.24].map((x) => <mesh key={`step-${x}`} position={[x, -0.12, 0.4]} rotation={[Math.PI / 2, 0, 0]} material={mats.black}><cylinderGeometry args={[0.03, 0.03, 1.8, 8]} /></mesh>)}
          {[-1.08, 1.08].map((x) => <mesh key={`heel-${x}`} position={[x, -0.12, -1.55]} material={mats.black}><boxGeometry args={[0.08, 0.42, 0.68]} /></mesh>)}
        </group>

        {/* White-over-black EC130 fuselage with a fine metallic separation stripe. */}
        <group position={[0, 1.25, 0.35]}>
          <mesh position={[0, -0.36, 0]} castShadow material={mats.black}><boxGeometry args={[2.18, 0.68, 3.85]} /></mesh>
          <mesh position={[0, 0.0, 0.05]} material={mats.gold}><boxGeometry args={[2.2, 0.065, 3.9]} /></mesh>
          <mesh position={[0, 0.56, -0.65]} castShadow material={mats.white}><boxGeometry args={[2.12, 0.72, 2.55]} /></mesh>
          <mesh position={[0, 0.92, -0.1]} castShadow material={mats.white}><boxGeometry args={[1.85, 0.25, 3.3]} /></mesh>
          <mesh position={[0, 0.36, 1.45]} rotation={[0.42, 0, 0]} material={mats.glass}><boxGeometry args={[1.96, 0.95, 1.55]} /></mesh>
          <mesh position={[0, 0.42, 0.25]} material={mats.glass}><boxGeometry args={[2.16, 0.78, 1.95]} /></mesh>
          <mesh position={[0, 0.15, 0.6]} material={mats.cabin}><boxGeometry args={[1.5, 0.55, 1.6]} /></mesh>
          <mesh position={[0, -0.12, 2.35]} rotation={[Math.PI / 2, 0, 0]} castShadow material={mats.black}><coneGeometry args={[1.02, 1.35, 20]} /></mesh>
          <mesh position={[0, 0.14, 2.15]} rotation={[0.35, 0, 0]} material={mats.white}><boxGeometry args={[1.65, 0.22, 0.95]} /></mesh>
          <group position={[0, 1.18, -0.85]}>
            <mesh castShadow material={mats.white}><boxGeometry args={[1.42, 0.68, 2.35]} /></mesh>
            <mesh position={[0, 0.05, 1.25]} material={mats.black}><boxGeometry args={[1.15, 0.46, 0.35]} /></mesh>
            <mesh position={[0.72, 0.02, -0.05]} rotation-y={Math.PI / 2} material={mats.decal}><planeGeometry args={[2.1, 0.62]} /></mesh>
            <mesh position={[-0.72, 0.02, -0.05]} rotation-y={-Math.PI / 2} material={mats.decal}><planeGeometry args={[2.1, 0.62]} /></mesh>
            <mesh position={[0, -0.02, -1.45]} rotation-x={Math.PI / 2 - 0.12} material={mats.exhaust}><cylinderGeometry args={[0.22, 0.26, 0.75, 16]} /></mesh>
          </group>
        </group>

        {/* Tail boom, stabilizer endplates, shrouded 10-blade Fenestron and ventral fin. */}
        <group position={[0, 1.52, -1.6]}>
          <mesh position={[0, 0, -2.05]} rotation={[Math.PI / 2, 0, 0]} castShadow material={mats.black}><cylinderGeometry args={[0.24, 0.56, 4.3, 18]} /></mesh>
          <mesh position={[0, 0.44, -0.35]} material={mats.white}><boxGeometry args={[0.55, 0.22, 1.2]} /></mesh>
          <mesh position={[0, 0.08, -2.95]} castShadow material={mats.black}><boxGeometry args={[2.35, 0.08, 0.48]} /></mesh>
          {[-1.18, 1.18].map((x) => <mesh key={x} position={[x, 0.14, -2.95]} material={mats.black}><boxGeometry args={[0.06, 0.52, 0.52]} /></mesh>)}
        </group>
        <group position={[0, 1.78, -5.85]} name="Fenestron_Ducted_Tail">
          <mesh rotation-y={Math.PI / 2} castShadow material={mats.black}><torusGeometry args={[0.72, 0.18, 16, 32]} /></mesh>
          <mesh rotation-z={Math.PI / 2} material={mats.fan}><cylinderGeometry args={[0.18, 0.18, 0.32, 16]} /></mesh>
          <group ref={fenestron}>
            {Array.from({ length: 10 }, (_, index) => <mesh key={index} position={[0, Math.sin(index * Math.PI / 5) * 0.36, Math.cos(index * Math.PI / 5) * 0.36]} rotation-x={(index * Math.PI) / 5} material={mats.fan}><boxGeometry args={[0.04, 0.46, 0.11]} /></mesh>)}
          </group>
          <mesh position={[0, 1.15, -0.18]} rotation-x={-0.32} castShadow material={mats.black}><boxGeometry args={[0.14, 1.35, 0.92]} /></mesh>
          <mesh position={[0, -0.82, -0.12]} rotation-x={0.25} material={mats.black}><boxGeometry args={[0.12, 0.48, 0.55]} /></mesh>
          <pointLight ref={strobe} position={[0, 1.92, -0.42]} color="#ef4444" distance={22} />
        </group>

        {/* Three-blade Starflex main rotor; it turns counter-clockwise viewed from above. */}
        <group ref={mainRotor} position={[0, 2.95, 0.15]}>
          <mesh position={[0, -0.12, 0]} material={mats.rotor}><cylinderGeometry args={[0.16, 0.22, 0.42, 16]} /></mesh>
          <mesh position={[0, 0.12, 0]} material={mats.black}><cylinderGeometry args={[0.32, 0.36, 0.16, 16]} /></mesh>
          {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle) => <group key={angle} rotation-y={angle}>
            <mesh position={[0.55, 0.08, 0]} material={mats.rotor}><boxGeometry args={[0.65, 0.08, 0.18]} /></mesh>
            <mesh position={[3.15, 0.08, 0]} castShadow material={mats.rotor}><boxGeometry args={[5.2, 0.035, 0.32]} /></mesh>
          </group>)}
        </group>
        <mesh position={[0, 0.02, 0]} onClick={start}><boxGeometry args={[3, 0.1, 8]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} /></mesh>
        {!flying && <Html position={[0, 4.1, 0]} distanceFactor={18} center><span style={{ padding: '5px 8px', borderRadius: 6, background: 'rgba(0,0,0,.68)', color: 'white', font: '600 12px system-ui', whiteSpace: 'nowrap' }}>EC130 5Y-TXM · click or press F to fly</span></Html>}
      </group>
      {flying && <Html fullscreen><div style={{ position: 'fixed', left: '50%', bottom: '22%', transform: 'translateX(-50%)', padding: '10px 14px', borderRadius: 10, background: 'rgba(0,0,0,.72)', color: 'white', font: '600 14px system-ui', pointerEvents: 'auto', whiteSpace: 'nowrap' }}>
        WASD fly · Space/Shift climb · R rotors · P livery · land on helipad or ground, then F
        <button type="button" onClick={land} style={{ marginLeft: 10, padding: '5px 10px', border: 0, borderRadius: 6, cursor: 'pointer' }}>Land</button>
      </div></Html>}
    </>
  )
}
