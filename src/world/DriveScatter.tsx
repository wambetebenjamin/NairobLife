/** Uploaded trees and street props, repeated across the city from lightweight copies. */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import { useModels, type ModelParts } from '../assets3d/parts'
import { useQuality } from '../state/gameStore'
import { hash01 } from '../core/random'
import { TREE_STRIDE, TREE_STYLE } from './geometry/trees'
import { PAVEMENT, offsetLine } from './geometry/ground'
import type { LoadedZone } from './zone/loadZone'

const UP = new Vector3(0, 1, 0)
const REACH = { low: 60, medium: 100, high: 150 } as const

interface Spot {
  x: number
  z: number
  yaw: number
  height: number
  model: number
}

function meshesFor(models: ModelParts[], capacity: number) {
  const group = new Group()
  const meshes = models.map((model) =>
    model.parts.map(({ geometry, material }) => {
      const mesh = new InstancedMesh(geometry, material, capacity)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
      return mesh
    }),
  )
  return { group, meshes }
}

/** Draw the spots nearest the camera; returns their positions in the list. */
function place(
  spots: Spot[],
  models: ModelParts[],
  meshes: InstancedMesh[][],
  x: number,
  z: number,
  reach: number,
) {
  const counts = models.map(() => 0)
  const shown: number[] = []
  const matrix = new Matrix4()
  const turn = new Quaternion()
  const at = new Vector3()
  const scale = new Vector3()
  spots.forEach((spot, i) => {
    if ((spot.x - x) ** 2 + (spot.z - z) ** 2 > reach * reach) return
    const list = meshes[spot.model]
    const slot = counts[spot.model]
    if (slot >= list[0]?.instanceMatrix.count) return
    counts[spot.model]++
    shown.push(i)
    scale.setScalar(spot.height / Math.max(0.001, models[spot.model].size.y))
    matrix.compose(at.set(spot.x, 0, spot.z), turn.setFromAxisAngle(UP, spot.yaw), scale)
    for (const mesh of list) mesh.setMatrixAt(slot, matrix)
  })
  meshes.forEach((list, m) =>
    list.forEach((mesh) => {
      mesh.count = counts[m]
      mesh.instanceMatrix.needsUpdate = true
    }),
  )
  return shown
}

const TREES = [{ name: 'broad_a' }, { name: 'broad_b' }, { name: 'cypress' }]
/** Share of tree sites that wear an uploaded tree. */
const SHARE = 0.3

export function DriveTrees({
  trees,
  base,
  baseHeight,
}: {
  trees: Float32Array
  base: RefObject<InstancedMesh | null>
  baseHeight: number
}) {
  const models = useModels(TREES)
  const quality = useQuality()
  const view = useMemo(() => meshesFor(models, 90), [models])
  const spots = useMemo(() => {
    const list: (Spot & { site: number })[] = []
    for (let i = 0; i < trees.length / TREE_STRIDE; i++) {
      const o = i * TREE_STRIDE
      // Keep mapped jacarandas on their bespoke purple multi-tier mesh.
      if (trees[o + 8] === TREE_STYLE.jacaranda || hash01(i, 71) > SHARE) continue
      const roll = hash01(i, 72)
      const model = roll < 0.45 ? 0 : roll < 0.9 ? 1 : 2
      list.push({
        x: trees[o], z: trees[o + 1], yaw: trees[o + 7], site: i, model,
        height: trees[o + 2],
      })
    }
    return list
  }, [trees])
  const state = useRef({ wait: 0, hidden: new Set<number>() })
  useEffect(() => () => view.meshes.flat().forEach((m) => m.dispose()), [view])

  useFrame(({ camera }, delta) => {
    const s = state.current
    s.wait -= delta
    const mesh = base.current
    if (s.wait > 0 || !mesh) return
    s.wait = 0.4
    const shown = place(spots, models, view.meshes, camera.position.x, camera.position.z, REACH[quality])
    const next = new Set(shown.map((i) => spots[i].site))
    const matrix = new Matrix4()
    const set = (site: number, visible: boolean) => {
      const o = site * TREE_STRIDE
      const size = visible ? trees[o + 2] / baseHeight : 0
      matrix.compose(
        new Vector3(trees[o], 0, trees[o + 1]),
        new Quaternion().setFromAxisAngle(UP, trees[o + 7]),
        new Vector3(size, size, size),
      )
      mesh.setMatrixAt(site, matrix)
    }
    for (const site of s.hidden) if (!next.has(site)) set(site, true)
    for (const site of next) set(site, false)
    s.hidden = next
    mesh.instanceMatrix.needsUpdate = true
  })

  return <primitive object={view.group} name="drive-trees" />
}

const PROPS = [
  { name: 'bench' }, { name: 'bike_a' }, { name: 'bike_b' }, { name: 'grass' },
  { name: 'elephant' }, { name: 'police_team' },
]
const PROP_HEIGHT = [0.9, 1.05, 1.05, 0.7, 2.4, 1.9]

export function DriveProps({ zone, start }: { zone: LoadedZone; start: { x: number; z: number } }) {
  const models = useModels(PROPS)
  const quality = useQuality()
  const view = useMemo(() => meshesFor(models, 90), [models])
  const spots = useMemo(() => {
    const { file, index } = zone
    const q = file.q
    const list: Spot[] = []
    const add = (model: number, x: number, z: number, yaw: number) => {
      if (index.buildingAt(x, z)) return false
      list.push({ model, x, z, yaw, height: PROP_HEIGHT[model] })
      return true
    }
    // Benches, bicycles and clumps of grass along the pavements.
    file.roads.forEach((road, r) => {
      if (!PAVEMENT[road.k] || road.e || road.lk) return
      const line = offsetLine(road.p.map((v) => v / q), road.w / 2 + 1.5)
      let carry = 11
      for (let i = 0; i + 3 < line.length; i += 2) {
        const length = Math.hypot(line[i + 2] - line[i], line[i + 3] - line[i + 1])
        for (; carry < length; carry += 23) {
          const t = carry / length
          const roll = hash01(r * 131 + i, Math.floor(carry))
          const model = roll < 0.3 ? 0 : roll < 0.4 ? 1 : roll < 0.5 ? 2 : roll < 0.8 ? 3 : -1
          if (model < 0) continue
          add(
            model,
            line[i] + (line[i + 2] - line[i]) * t,
            line[i + 1] + (line[i + 3] - line[i + 1]) * t,
            Math.atan2(line[i + 2] - line[i], line[i + 3] - line[i + 1]) + (model === 0 ? Math.PI / 2 : 0),
          )
        }
        carry -= length
      }
    })
    // One of each landmark close to where the player starts.
    for (const [model, radius] of [[4, 16], [5, 11]] as const) {
      for (let k = 0; k < 16; k++) {
        const angle = (k / 16) * Math.PI * 2 + model
        if (add(model, start.x + Math.cos(angle) * radius, start.z + Math.sin(angle) * radius, -angle)) break
      }
    }
    return list
  }, [zone, start])
  const wait = useRef(0)
  useEffect(() => () => view.meshes.flat().forEach((m) => m.dispose()), [view])

  useFrame(({ camera }, delta) => {
    wait.current -= delta
    if (wait.current > 0) return
    wait.current = 0.4
    place(spots, models, view.meshes, camera.position.x, camera.position.z, REACH[quality] * 0.7)
  })

  return <primitive object={view.group} name="drive-props" />
}
