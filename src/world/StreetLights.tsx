/** Street lights along both sides of the ground-level roads, glowing after dark. */
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { BoxGeometry, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from 'three'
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
    return [
      { geometry: new BoxGeometry(0.16, 7, 0.16).translate(0, 3.5, 0), material: metal },
      { geometry: new BoxGeometry(1.6, 0.1, 0.1).translate(0.8, 7, 0), material: metal },
      { geometry: new BoxGeometry(0.6, 0.16, 0.3).translate(1.6, 6.92, 0), material: lamp },
    ]
  }, [])
  const spots = useMemo(() => place(roads, q), [roads, q])
  const meshes = useRef<(InstancedMesh | null)[]>([])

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

  useFrame(() => {
    computeSky(runtime.time, useGame.getState().settings.haze, sky)
    parts[2]!.material.color.set(sky.night > 0.3 ? '#ffe2a0' : '#8d8d85')
  })

  return (
    <group name="street-lights">
      {parts.map((part, i) => (
        <instancedMesh key={`${i}:${spots.length}`} ref={(m) => void (meshes.current[i] = m)} args={[part.geometry, part.material, spots.length]} />
      ))}
    </group>
  )
}
