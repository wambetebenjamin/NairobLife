/**
 * Every building in the zone: one mesh per 400 m chunk, all sharing one material.
 *
 * The same triangles double as the collision shape, so what you see is exactly what you
 * bump into (and what you can stand on, if you find a way up): one trimesh per chunk, from
 * the very arrays the mesh is built from. The one model that is not map geometry, the
 * Cooperative Bank House, is fitted to a footprint and collided with the same box.
 */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { runtime } from '../state/runtime'
import { useGLTF } from '@react-three/drei'
import { Box3, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { toBufferGeometry } from './geometry/toBufferGeometry'
import { createBuildingMaterial } from './materials/buildingMaterial'
import { cooperativeHouseCollider, cooperativeHouseSite } from './cooperativeHouse'
import { buildingColliders } from './physics/buildingColliders'
import { useStaticColliders } from './physics/useStaticColliders'
import type { BuildingChunk } from './zone/protocol'
import type { ZoneBuilding } from './zone/format'

export function Buildings({ chunks, buildings, q }: { chunks: BuildingChunk[]; buildings: ZoneBuilding[]; q: number }) {
  const material = useMemo(() => createBuildingMaterial(), [])
  const geometries = useMemo(() => chunks.map((chunk) => toBufferGeometry(chunk.mesh)), [chunks])

  useEffect(() => () => geometries.forEach((geometry) => geometry.dispose()), [geometries])
  useEffect(() => () => material.dispose(), [material])

  useFrame(() => {
    material.emissiveIntensity = Math.max(0, Math.min(1, runtime.night)) * 1.4
  })

  // The triangles below and the collision shapes here are one and the same array, mounted
  // at the same origin: see physics/buildingColliders.ts.
  useStaticColliders((rapier) => buildingColliders(rapier, chunks), [chunks])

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


/**
 * The Drive co-op model, fitted to the real Cooperative Bank House footprint in Nairobi CBD.
 *
 * The fit, the plot and the collider are all in ./cooperativeHouse.ts, so that the box a car
 * hits is the box that was drawn — which was not true until it was mounted here.
 */
function DriveCooperativeHouse({ buildings, q }: { buildings: ZoneBuilding[]; q: number }) {
  const { scene: source } = useGLTF('/assets/drive/imported/building_cooperative_bank_house.glb')
  const site = useMemo(() => cooperativeHouseSite(buildings, q), [buildings, q])
  useStaticColliders((rapier) => cooperativeHouseCollider(rapier, site), [site])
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
