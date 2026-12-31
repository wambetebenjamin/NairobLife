/**
 * Trees, drawn with instancing: one draw call for wood and one for foliage.
 *
 * Every tree in the zone is baked into two merged meshes when the zone loads (see
 * geometry/trees.ts), so a few thousand of them cost two draw calls, not a few thousand
 * draw calls. Each is a real little model: a tapered, leaning trunk with fork branches,
 * and a canopy of overlapping lumps that carries the light on top and the shade
 * underneath. Palms get arcing fronds, acacias a flat umbrella, cypresses a spire.
 *
 * The foliage sways in the wind: one shared uniform, and a phase baked into each tree's
 * vertices so that an avenue ripples through a gust rather than swaying as one sheet. Rain
 * brings more wind with it.
 */
import { DriveTrees } from './DriveScatter'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { TREE_STRIDE, TREE_STYLE, buildTreeMesh, packTrees, trunkRadius, type TreeChunk, type TreeMesh } from './geometry/trees'
import { createFoliageMaterial, foliageUniforms } from './materials/foliageMaterial'
import { useStaticColliders } from './physics/useStaticColliders'

/** A BufferGeometry from the plain arrays the tree builder made. */
function toGeometry(mesh: TreeMesh): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
  geometry.setAttribute('color', new BufferAttribute(mesh.colors, 3))
  // Which gust each tree is riding. One float per vertex, written at bake time; the foliage
  // material reads it, the bark material ignores it. No extra draw call: it is an attribute
  // on a mesh that is already being submitted, not a mesh of its own.
  geometry.setAttribute('aSway', new BufferAttribute(mesh.sway, 1))
  geometry.setIndex(new BufferAttribute(mesh.indices, 1))
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()
  return geometry
}

export function Trees({ trees, chunks }: { trees: Float32Array; chunks: TreeChunk[] }) {
  const count = trees.length / TREE_STRIDE
  const phase = useGame((state) => state.phase)
  const sourceTree = useGLTF('/assets/drive/trees/drive-tree-09.glb')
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
      // Some sites get one of the uploaded trees instead; DriveScatter swaps them by distance.
      const jacaranda = trees[o + 8] === TREE_STYLE.jacaranda
      scale.setScalar(jacaranda ? 0 : trees[o + 2] / sourceHeight)
      rotation.setFromAxisAngle(new Vector3(0, 1, 0), trees[o + 7])
      matrix.compose(position, rotation, scale)
      mesh.setMatrixAt(i, matrix)
      tint.setRGB(trees[o + 4], trees[o + 5], trees[o + 6])
      mesh.setColorAt(i, tint)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [trees, count, sourceHeight])

  const jacaranda = useMemo(() => {
    const indices: number[] = []
    for (let i = 0; i < count; i++) if (trees[i * TREE_STRIDE + 8] === TREE_STYLE.jacaranda) indices.push(i)
    const geometry = buildTreeMesh(packTrees(trees, indices))
    return { wood: toGeometry(geometry.wood), leaves: toGeometry(geometry.leaves) }
  }, [trees, count])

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

  useEffect(() => () => { jacaranda.wood.dispose(); jacaranda.leaves.dispose() }, [jacaranda])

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
      <mesh geometry={jacaranda.wood} material={assets.bark} castShadow receiveShadow name="jacaranda-verge-trunks" />
      <mesh geometry={jacaranda.leaves} material={assets.foliage} castShadow receiveShadow name="jacaranda-blossoms-and-petal-carpets" />
      <DriveTrees trees={trees} base={sourceRef} baseHeight={sourceHeight} />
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
