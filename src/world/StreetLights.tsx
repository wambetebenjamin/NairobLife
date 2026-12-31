/** Street lights along both sides of the ground-level roads, glowing after dark. */
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { BoxGeometry, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PointLight } from 'three'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { computeSky, createSkyState } from './environment/skyModel'
import type { ZoneRoad } from './zone/format'

const KINDS = /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)/
const SPACING = 34

function place(roads: ZoneRoad[], q: number) {
  const segments: [number, number, number, number, number][] = []
  for (const r of roads) {
    if (r.br || r.e || !KINDS.test(r.k)) continue
    for (let i = 0; i + 3 < r.p.length; i += 2) segments.push([r.p[i]! / q, r.p[i + 1]! / q, r.p[i + 2]! / q, r.p[i + 3]! / q, r.w / 2])
  }
  const onRoad = (x: number, z: number) =>
    segments.some(([ax, az, bx, bz, half]) => {
      if (Math.min(ax, bx) - half > x || Math.max(ax, bx) + half < x) return false
      const dx = bx - ax, dz = bz - az
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      return Math.hypot(x - ax - dx * t, z - az - dz * t) < half
    })
  const out: { x: number; z: number; yaw: number }[] = []
  const taken = new Set<string>()
  let side = 1
  for (const [ax, az, bx, bz, half] of segments) {
    const length = Math.hypot(bx - ax, bz - az)
    for (let d = SPACING / 2; d < length; d += SPACING) {
      side = -side
      const nx = (-(bz - az) / length) * side, nz = ((bx - ax) / length) * side
      const x = ax + ((bx - ax) * d) / length + nx * (half + 0.9)
      const z = az + ((bz - az) * d) / length + nz * (half + 0.9)
      const cell = `${Math.round(x / 14)}:${Math.round(z / 14)}`
      if (taken.has(cell) || onRoad(x, z)) continue
      taken.add(cell)
      // Local +x reaches back over the road.
      out.push({ x, z, yaw: Math.atan2(nz, -nx) })
    }
  }
  return out
}

export function StreetLights({ roads, q }: { roads: ZoneRoad[]; q: number }) {
  const sky = useMemo(createSkyState, [])
  const parts = useMemo(() => {
    const metal = new MeshStandardMaterial({ color: '#7d848a' })
    const lamp = new MeshBasicMaterial({ color: '#8d8d85', toneMapped: false })
    const arm = (side: 1 | -1) => [
      { geometry: new BoxGeometry(0.85, 0.1, 0.12).rotateZ(side * 0.12).translate(side * 0.42, 6.85, 0), material: metal },
      { geometry: new BoxGeometry(0.9, 0.1, 0.12).rotateZ(-side * 0.08).translate(side * 1.25, 6.98, 0), material: metal },
      { geometry: new BoxGeometry(0.6, 0.16, 0.3).translate(side * 1.68, 6.89, 0), material: lamp },
    ]
    return [
      { geometry: new BoxGeometry(0.16, 7, 0.16).translate(0, 3.5, 0), material: metal },
      ...arm(1),
      ...arm(-1),
    ]
  }, [])
  const spots = useMemo(() => place(roads, q), [roads, q])
  const meshes = useRef<(InstancedMesh | null)[]>([])
  const lights = useRef<(PointLight | null)[]>([])
  const lightPositions = useRef<number[]>([])
  const lightTimer = useRef(0)

  useLayoutEffect(() => {
    const o = new Object3D()
    for (const mesh of meshes.current) {
      if (!mesh) continue
      spots.forEach((s, i) => {
        o.position.set(s.x, 0, s.z)
        o.rotation.set(0, s.yaw, 0)
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }, [spots])

  useFrame((_, delta) => {
    computeSky(runtime.time, useGame.getState().settings.haze, sky)
    const lit = sky.night > 0.3
    for (const index of [3, 6]) parts[index]!.material.color.set(lit ? '#ffe2a0' : '#8d8d85')
    lightTimer.current -= delta
    if (lightTimer.current <= 0) {
      lightTimer.current = 0.25
      const nearest: { index: number; distance: number }[] = []
      for (let i = 0; i < spots.length; i++) {
        const dx = spots[i]!.x - runtime.player.x
        const dz = spots[i]!.z - runtime.player.z
        const distance = dx * dx + dz * dz
        if (distance > 48 * 48) continue
        if (nearest.length < lights.current.length) nearest.push({ index: i, distance })
        else {
          let furthest = 0
          for (let j = 1; j < nearest.length; j++) if (nearest[j]!.distance > nearest[furthest]!.distance) furthest = j
          if (distance < nearest[furthest]!.distance) nearest[furthest] = { index: i, distance }
        }
      }
      lightPositions.current = nearest.map((item) => item.index)
    }
    lights.current.forEach((light, index) => {
      if (!light) return
      const spot = spots[lightPositions.current[index] ?? -1]
      if (!lit || !spot) {
        light.intensity = 0
        return
      }
      light.position.set(spot.x, 6.6, spot.z)
      light.intensity = 26
    })
  })

  return (
    <group name="street-lights">
      {parts.map((part, i) => (
        <instancedMesh key={`${i}:${spots.length}`} ref={(m) => void (meshes.current[i] = m)} args={[part.geometry, part.material, spots.length]} />
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <pointLight key={i} ref={(light) => void (lights.current[i] = light)} color="#ffd68a" intensity={0} distance={24} decay={2} />
      ))}
    </group>
  )
}
