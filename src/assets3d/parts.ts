/** Turns a loaded model into instancing-ready parts, standing on the ground and centred. */
import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import { Box3, BufferGeometry, Mesh, Vector3, type Material, type Object3D } from 'three'

export const LITE = '/assets/drive/lite/'

export interface ModelParts {
  parts: { geometry: BufferGeometry; material: Material }[]
  size: Vector3
}

/** `yaw` turns the model so its front points along +z. */
export function toParts(scene: Object3D, yaw = 0): ModelParts {
  scene.updateMatrixWorld(true)
  const parts: ModelParts['parts'] = []
  const bounds = new Box3()
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld)
    geometry.rotateY(yaw)
    geometry.computeBoundingBox()
    bounds.union(geometry.boundingBox!)
    parts.push({ geometry, material: node.material as Material })
  })
  const centre = bounds.getCenter(new Vector3())
  for (const { geometry } of parts) geometry.translate(-centre.x, -bounds.min.y, -centre.z)
  return { parts, size: bounds.getSize(new Vector3()) }
}

/** Load several lightweight models at once. */
export function useModels(list: readonly { name: string; yaw?: number }[]): ModelParts[] {
  const loaded = useGLTF(list.map((entry) => `${LITE}${entry.name}.glb`))
  return useMemo(
    () => loaded.map((gltf, i) => toParts(gltf.scene, list[i].yaw)),
    [loaded, list],
  )
}
