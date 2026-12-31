/** The fictional matatu tour follows the road graph while a chase camera shows the city. */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MeshLambertMaterial, Vector3, type Group } from 'three'
import { VEHICLES } from '../../config/vehicles'
import { useGame } from '../../state/gameStore'
import { runtime } from '../../state/runtime'
import { buildVehicleModel, buildWheelGeometry } from '../models/vehicleModels'
import { ridePose } from './routes'
import { applyVehiclePose } from '../view/vehiclePose'

export function Ride({ onArrival }: { onArrival: () => void }) {
  const ref = useRef<Group>(null)
  const assets = useMemo(
    () => ({
      model: buildVehicleModel('matatu'),
      wheel: buildWheelGeometry(),
      material: new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.82, depthWrite: false }),
      seat: new MeshLambertMaterial({ color: '#34251f' }),
    }),
    [],
  )
  const target = useMemo(() => new Vector3(), [])
  const onRide = useGame((state) => state.ride)
  const music = useGame((state) => state.nganyaMusic)
  useEffect(() => {
    if (!onRide || !music) return
    const context = new AudioContext()
    void context.resume()
    const notes = [261.63, 329.63, 392, 329.63, 293.66, 392, 440, 392]
    let step = 0
    const timer = window.setInterval(() => {
      const now = context.currentTime
      const kick = context.createOscillator()
      const bass = context.createGain()
      kick.type = 'sine'
      kick.frequency.setValueAtTime(112, now)
      kick.frequency.exponentialRampToValueAtTime(38, now + 0.18)
      bass.gain.setValueAtTime(0.23, now)
      bass.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
      kick.connect(bass).connect(context.destination)
      kick.start(now)
      kick.stop(now + 0.23)

      const pluck = context.createOscillator()
      const tone = context.createGain()
      pluck.type = 'triangle'
      pluck.frequency.setValueAtTime(notes[step++ % notes.length], now)
      tone.gain.setValueAtTime(0.045, now)
      tone.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
      pluck.connect(tone).connect(context.destination)
      pluck.start(now)
      pluck.stop(now + 0.15)
    }, 185)
    return () => {
      window.clearInterval(timer)
      void context.close()
    }
  }, [music, onRide])
  useEffect(
    () => () => {
      assets.model.body.dispose()
      assets.wheel.dispose()
      assets.material.dispose()
      assets.seat.dispose()
    },
    [assets],
  )
  useFrame(({ camera }, delta) => {
    const ride = runtime.ride,
      group = ref.current
    if (!group) return
    group.visible = !!ride
    if (!ride) return
    if (useGame.getState().phase === 'playing')
      ride.distance = Math.min(
        ride.route.length,
        ride.distance + ride.speed * Math.min(delta, 0.05),
      )
    const p = ridePose(ride.route, ride.distance)
    applyVehiclePose(group, { x: p.x, y: 0, z: p.z, yaw: p.yaw, pitch: 0 })
    Object.assign(runtime.player, {
      x: p.x,
      y: 0,
      z: p.z,
      yaw: p.yaw,
      speed: ride.speed,
      verticalSpeed: 0,
    })
    // Seated passenger view beside a side window, looking out across the moving street.
    // The softly translucent body keeps the model's windows and city readable together.
    const sideX = Math.cos(p.yaw)
    const sideZ = -Math.sin(p.yaw)
    camera.position.set(p.x + sideX * 0.68, 1.72, p.z + sideZ * 0.68)
    target.set(p.x + sideX * 34 + Math.sin(p.yaw) * 1.8, 2.15, p.z + sideZ * 34 + Math.cos(p.yaw) * 1.8)
    camera.lookAt(target)
    if (ride.distance >= ride.route.length) onArrival()
  }, -9)
  const spec = VEHICLES.matatu
  return (
    <group ref={ref} visible={false} name="ride-matatu">
      <mesh geometry={assets.model.body} material={assets.material} />
      {/* Simple leather passenger seats make the cabin read as an occupied Nganya interior. */}
      {[-1.35, -0.2, 0.95, 2.1].flatMap((z) => [-0.68, 0.68].map((x) => (
        <group key={`${x}:${z}`} position={[x, 0, z]}>
          <mesh position={[0, 0.62, 0]} material={assets.seat}><boxGeometry args={[0.62, 0.14, 0.68]} /></mesh>
          <mesh position={[0, 1.03, -0.22]} material={assets.seat}><boxGeometry args={[0.62, 0.76, 0.14]} /></mesh>
        </group>
      )))}
      {assets.model.wheels.map((wheel, i) => (
        <mesh
          key={i}
          geometry={assets.wheel}
          material={assets.material}
          position={[wheel.x, spec.wheelRadius, -wheel.forward]}
          scale={[spec.wheelWidth, spec.wheelRadius * 2, spec.wheelRadius * 2]}
        />
      ))}
    </group>
  )
}
