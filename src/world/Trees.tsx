/**
 * Trees, drawn with instancing: one draw call for wood and one for foliage.
 *
 * Every tree in the zone is baked into two merged meshes when the zone loads (see
 * geometry/trees.ts), so a few thousand of them cost two draw calls, not a few thousand
 * draw calls. Each is a real little model: a tapered, leaning trunk with fork branches,
 * and a canopy of overlapping lumps that carries the light on top and the shade
 * underneath. Palms get arcing fronds, acacias a flat umbrella, cypresses a spire.
 *
 * The foliage sways in the wind: one shared uniform and each tree's own position, so an
 * avenue moves together in a gust. Rain brings more wind with it.
 */
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { useEffect, useMemo, useRef } from 'react'
import { Box3, BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { TREE_STRIDE, trunkRadius, type TreeChunk, type TreeMesh } from './geometry/trees'
import { createFoliageMaterial, foliageUniforms } from './materials/foliageMaterial'
import { useStaticColliders } from './physics/useStaticColliders'

/** A BufferGeometry from the plain arrays the tree builder made. */
function toGeometry(mesh: TreeMesh): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
  geometry.setAttribute('color', new BufferAttribute(mesh.colors, 3))
  geometry.setIndex(new BufferAttribute(mesh.indices, 1))
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()
  return geometry
}

export function Trees({ trees, chunks }: { trees: Float32Array; chunks: TreeChunk[] }) {
  const count = trees.length / TREE_STRIDE
  const phase = useGame((state) => state.phase)
  const sourceTree = useGLTF('/assets/drive/trees/drive-tree-09.glb')
  const banyanSource = useGLTF('/assets/drive/imported/tree_banyan_large.glb')
  const cypressSource = useGLTF('/assets/drive/imported/tree_cypress_tall.glb')
  const broadTreeASource = useGLTF('/assets/drive/imported/tree_broad_canopy_a.glb')
  const broadTreeBSource = useGLTF('/assets/drive/imported/tree_broad_canopy_b.glb')
  const banyanModel = useMemo(() => {
    const object = clone(banyanSource.scene)
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const factor = 10 / Math.max(size.y, 0.01)
    object.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor)
    object.scale.setScalar(factor)
    object.traverse((node) => {
      if ('isMesh' in node && node.isMesh) {
        node.castShadow = true
        node.receiveShadow = true
      }
    })
    return object
  }, [banyanSource.scene])
  const cypressModel = useMemo(() => {
    const object = clone(cypressSource.scene)
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const factor = 9 / Math.max(size.y, 0.01)
    object.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor)
    object.scale.setScalar(factor)
    object.traverse((node) => { if ('isMesh' in node && node.isMesh) { node.castShadow = true; node.receiveShadow = true } })
    return object
  }, [cypressSource.scene])
  const broadTreeModels = useMemo(() => [broadTreeASource.scene, broadTreeBSource.scene].map((source) => {
    const object = clone(source)
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const factor = 1 / Math.max(size.y, 0.01)
    object.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor)
    object.scale.setScalar(factor)
    object.traverse((node) => { if ('isMesh' in node && node.isMesh) { node.castShadow = true; node.receiveShadow = true } })
    return object
  }), [broadTreeASource.scene, broadTreeBSource.scene])
  const sourceMesh = useMemo(() => {
    let found: BufferGeometry | undefined
    sourceTree.scene.traverse((node) => {
      if (!found && node instanceof Mesh) found = node.geometry.clone()
    })
    if (!found) throw new Error('Drive tree asset has no renderable mesh')
    // The Drive model is authored Z-up; convert to the game's Y-up world before
    // centring it on the trunk and measuring its full height.
    found.rotateX(-Math.PI / 2)
    found.computeBoundingBox()
    const box = found.boundingBox!
    found.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2)
    return found
  }, [sourceTree.scene])
  const sourceHeight = useMemo(() => {
    sourceMesh.computeBoundingBox()
    return Math.max(0.01, sourceMesh.boundingBox!.max.y)
  }, [sourceMesh])
  const sourceRef = useRef<InstancedMesh>(null)

  useEffect(() => {
    const mesh = sourceRef.current
    if (!mesh) return
    const position = new Vector3()
    const scale = new Vector3()
    const rotation = new Quaternion()
    const matrix = new Matrix4()
    const tint = new Color()
    for (let i = 0; i < count; i++) {
      const o = i * TREE_STRIDE
      position.set(trees[o], 0, trees[o + 1])
      // Replace the first procedural tree at its map-selected site with the supplied banyan.
      scale.setScalar(i < 4 ? 0 : trees[o + 2] / sourceHeight)
      rotation.setFromAxisAngle(new Vector3(0, 1, 0), trees[o + 7])
      matrix.compose(position, rotation, scale)
      mesh.setMatrixAt(i, matrix)
      tint.setRGB(trees[o + 4], trees[o + 5], trees[o + 6])
      mesh.setColorAt(i, tint)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [trees, count, sourceHeight])

  const assets = useMemo(
    () => ({
      chunks: chunks.map((chunk) => ({
        key: `${chunk.cx},${chunk.cz}`,
        wood: toGeometry(chunk.wood),
        leaves: toGeometry(chunk.leaves),
      })),
      bark: createFoliageMaterial({ sway: false }),
      foliage: createFoliageMaterial(),
    }),
    [chunks],
  )

  useEffect(
    () => () => {
      for (const chunk of assets.chunks) {
        chunk.wood.dispose()
        chunk.leaves.dispose()
      }
      assets.bark.dispose()
      assets.foliage.dispose()
    },
    [assets],
  )

  // The wind moves while the city is alive, and stops dead when the game is paused. It
  // blows harder in the rain.
  useFrame((_, delta) => {
    if (phase !== 'playing' && phase !== 'menu') return
    foliageUniforms.uTime.value += Math.min(delta, 0.05)
    foliageUniforms.uWind.value = 0.55 + runtime.rain * 0.9
  })

  // Trunks are solid; canopies are not, so you can walk under any tree.
  useStaticColliders(
    (rapier) => {
      const colliders = []
      for (let i = 0; i < count; i++) {
        const o = i * TREE_STRIDE
        const r = trunkRadius(trees[o + 2]) * 0.9
        colliders.push(
          rapier.ColliderDesc.cylinder(1.5, r).setTranslation(trees[o], 1.5, trees[o + 1]),
        )
      }
      return colliders
    },
    [trees, count],
  )

  if (count === 0) return null
  return (
    <group name="trees">
      <group name="drive-banyan-tree" position={[trees[0], 0, trees[1]]}>
        <primitive object={banyanModel} />
      </group>
      {count > 1 && <group name="drive-cypress-tree" position={[trees[TREE_STRIDE], 0, trees[TREE_STRIDE + 1]]}><primitive object={cypressModel} /></group>}
      {count > 2 && <group name="drive-broad-tree-a" position={[trees[TREE_STRIDE * 2], 0, trees[TREE_STRIDE * 2 + 1]]} scale={trees[TREE_STRIDE * 2 + 2]}><primitive object={broadTreeModels[0]} /></group>}
      {count > 3 && <group name="drive-broad-tree-b" position={[trees[TREE_STRIDE * 3], 0, trees[TREE_STRIDE * 3 + 1]]} scale={trees[TREE_STRIDE * 3 + 2]}><primitive object={broadTreeModels[1]} /></group>}
      <instancedMesh
        ref={sourceRef}
        args={[sourceMesh, undefined, count]}
        castShadow
        receiveShadow
        frustumCulled={false}
      >
        <meshStandardMaterial color="white" roughness={0.88} vertexColors={false} />
      </instancedMesh>
    </group>
  )
}
