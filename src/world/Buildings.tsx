/**
 * Every building in the zone: one mesh per 400 m chunk, all sharing one material.
 *
 * The same triangles double as the collision shape, so what you see is exactly what you
 * bump into (and what you can stand on, if you find a way up).
 */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { runtime } from '../state/runtime'
import { useGLTF } from '@react-three/drei'
import { Box3, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { toBufferGeometry } from './geometry/toBufferGeometry'
import { createBuildingMaterial } from './materials/buildingMaterial'
import { useStaticColliders } from './physics/useStaticColliders'
import type { BuildingChunk } from './zone/protocol'
import type { ZoneBuilding } from './zone/format'

export function Buildings({ chunks, buildings, q }: { chunks: BuildingChunk[]; buildings: ZoneBuilding[]; q: number }) {
  const material = useMemo(() => createBuildingMaterial(), [])
  const geometries = useMemo(() => chunks.map((chunk) => toBufferGeometry(chunk.mesh)), [chunks])

  useEffect(() => () => geometries.forEach((geometry) => geometry.dispose()), [geometries])
  useEffect(() => () => {
    const sets = material.userData.facadeTextures as ReturnType<typeof import('./nairobiBuildingTextures').createNairobiFacadeTextures> | undefined
    if (sets) for (const set of Object.values(sets)) {
      set.map.dispose()
      set.roughnessMap.dispose()
      set.emissiveMap.dispose()
    }
    material.dispose()
  }, [material])

  useFrame(() => {
    material.emissiveIntensity = Math.max(0, Math.min(1, runtime.night)) * 1.4
  })

  useStaticColliders(
    (rapier) =>
      chunks
        .filter((chunk) => chunk.mesh.indices.length > 0)
        .map((chunk) => rapier.ColliderDesc.trimesh(chunk.mesh.positions, chunk.mesh.indices)),
    [chunks],
  )

  return (
    <group name="buildings">
      <DriveCooperativeHouse buildings={buildings} q={q} />
      {chunks.map((chunk, i) => (
        <mesh
          key={`${chunk.cx},${chunk.cz}`}
          geometry={geometries[i]}
          material={material}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  )
}


/** The Drive co-op model is fitted to the real Cooperative Bank House footprint in Nairobi CBD. */
function DriveCooperativeHouse({ buildings, q }: { buildings: ZoneBuilding[]; q: number }) {
  const { scene: source } = useGLTF('/assets/drive/imported/building_cooperative_bank_house.glb')
  const site = useMemo(() => {
    const building = buildings.find((candidate) => candidate.n === 'Cooperative Bank House')
    if (!building) return null
    const xs = building.p.filter((_, i) => i % 2 === 0)
    const zs = building.p.filter((_, i) => i % 2 === 1)
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / (2 * q),
      z: (Math.min(...zs) + Math.max(...zs)) / (2 * q),
      width: (Math.max(...xs) - Math.min(...xs)) / q,
      depth: (Math.max(...zs) - Math.min(...zs)) / q,
      height: building.h,
      base: building.b ?? 0,
    }
  }, [buildings, q])
  const model = useMemo(() => {
    const object = clone(source)
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const sx = (site?.width ?? size.x) / Math.max(size.x, 0.01)
    const sy = (site?.height ?? size.y) / Math.max(size.y, 0.01)
    const sz = (site?.depth ?? size.z) / Math.max(size.z, 0.01)
    object.position.set(-center.x * sx, -bounds.min.y * sy, -center.z * sz)
    object.scale.set(sx, sy, sz)
    object.traverse((node) => {
      if ('isMesh' in node && node.isMesh) {
        node.castShadow = true
        node.receiveShadow = true
      }
    })
    return object
  }, [source, site])
  if (!site) return null
  return (
    <group position={[site.x, site.base, site.z]} name="drive-cooperative-bank-house">
      <primitive object={model} />
    </group>
  )
}
