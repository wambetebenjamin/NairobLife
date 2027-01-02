/**
 * Everything that stands still: ground, buildings, flyovers, trees and the zone edge.
 * Must be rendered inside <Physics>, because each part registers its own collision.
 *
 * Vehicles are not here: they move, so they have a folder of their own (src/vehicles).
 *
 * TODO(matatus): matatu stages are in the zone data (file.pois, kind "stage", with SACCO
 * names and routes). A matatu is parked at each; Phase 3 runs routes between them.
 * TODO(traffic): the road graph for traffic AI comes from file.roads (one-way flags and
 * lane counts are already baked).
 */
import { Suspense, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { Box3, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import type { ZoneLine, ZoneRoad } from './zone/format'
import { Boundary } from './Boundary'
import { Buildings } from './Buildings'
import { Ground } from './Ground'
import { Expressway } from './Expressway'
import { Kicc } from './Kicc'
import { KiccVisit } from './KiccVisit'
import { KiccLiftWithPassenger } from './KiccLiftWithPassenger'
import { NairobiStreetProps } from './NairobiStreetProps'
import { FareMissions } from './FareMissions'
import { Eurocopter5YTXM } from './Eurocopter5YTXM'
import { NairobiSkylineBuildings } from './NairobiSkylineBuildings'
import { NairobiDroneTour } from './NairobiDroneTour'
import { ParkAssets } from './ParkAssets'
import { Parliament } from './Parliament'
import { RaisedRoads } from './RaisedRoads'
import { TalantaGroundTour, TalantaStadium } from './TalantaStadium'
import { StreetLights } from './StreetLights'
import { Trees } from './Trees'
import { DriveProps } from './DriveScatter'
import type { LoadedZone } from './zone/loadZone'

export function World({ zone, start }: { zone: LoadedZone; start: { x: number; z: number } }) {
  return (
    <group name={`zone:${zone.id}`}>
      <Ground zone={zone} />
      <NairobiStreetProps zone={zone} />
      <Suspense fallback={null}><Buildings chunks={zone.geometry.chunks} buildings={zone.file.buildings} q={zone.file.q} /></Suspense>
      <RaisedRoads mesh={zone.geometry.raised} />
      <StreetLights roads={zone.file.roads} q={zone.file.q} />
      <Expressway roads={zone.file.roads} q={zone.file.q} />
      <Suspense fallback={null}><DriveExpresswayPillars roads={zone.file.roads} q={zone.file.q} /></Suspense>
      <Suspense fallback={null}><DriveSteelFootbridge roads={zone.file.roads} q={zone.file.q} /></Suspense>
      <Suspense fallback={null}><DriveCommuterTrain rails={zone.file.rails} q={zone.file.q} /></Suspense>
      <Suspense fallback={null}><ParkAssets areas={zone.file.areas} q={zone.file.q} /></Suspense>
      <Suspense fallback={null}><Trees trees={zone.geometry.trees} chunks={zone.geometry.treeChunks} /></Suspense>
      {zone.id === 'nairobi-cbd' && <Kicc />}
      {zone.id === 'nairobi-cbd' && <KiccVisit />}
      {zone.id === 'nairobi-cbd' && <KiccLiftWithPassenger position={[1, 0, 6]} />}
      {zone.id === 'nairobi-cbd' && <Eurocopter5YTXM />}
      {zone.id === 'nairobi-cbd' && <NairobiSkylineBuildings />}
      {zone.id === 'nairobi-cbd' && <NairobiDroneTour />}
      {/* Talanta's real ground is in Ruaka, outside this zone: the bowl stands on the largest cleared plot the mapped CBD offers, and world/talantaStadium.test.ts keeps that sentence true. */}
      {zone.id === 'nairobi-cbd' && <TalantaStadium />}
      {zone.id === 'nairobi-cbd' && <TalantaGroundTour />}
      {zone.id === 'nairobi-cbd' && <Parliament />}
      {/* The fare rings stand on mapped CBD ground only: the loop needs the landmark coordinates in
          config/landmarks.ts, and no other zone has them yet. */}
      {zone.id === 'nairobi-cbd' && <FareMissions />}
      <Suspense fallback={null}><DriveProps zone={zone} start={start} /></Suspense>
      <Boundary bounds={zone.index.bounds} />
    </group>
  )
}


/** Add the supplied Nairobi Expressway piers at mapped bridge positions, scaled to deck height. */
function DriveExpresswayPillars({ roads, q }: { roads: ZoneRoad[]; q: number }) {
  const { scene: source } = useGLTF('/assets/drive/imported/structure_expressway_pillar.glb')
  const supports = useMemo(() => {
    const result: { x: number; z: number; height: number; yaw: number; id: string }[] = []
    for (const road of roads) {
      if (!road.br || road.n !== 'Nairobi Expressway' || road.k !== 'motorway') continue
      const count = road.p.length / 2
      let travelled = 0
      let next = 120
      for (let i = 0; i + 1 < count; i++) {
        const ax = road.p[i * 2] / q, az = road.p[i * 2 + 1] / q
        const bx = road.p[i * 2 + 2] / q, bz = road.p[i * 2 + 3] / q
        const dx = bx - ax, dz = bz - az
        const segment = Math.hypot(dx, dz)
        if (segment < 0.1) continue
        while (travelled + segment >= next && result.length < 28) {
          const t = (next - travelled) / segment
          const h0 = (road.e?.[i] ?? 0) / q
          const h1 = (road.e?.[i + 1] ?? 0) / q
          const height = h0 + (h1 - h0) * t
          if (height > 4) result.push({ x: ax + dx * t, z: az + dz * t, height, yaw: Math.atan2(-dz, dx), id: `${i}:${Math.round(next)}` })
          next += 120
        }
        travelled += segment
      }
    }
    return result
  }, [roads, q])
  const pillars = useMemo(
    () => supports.map((support) => {
      const model = clone(source)
      model.scale.y = support.height / 3.02
      model.updateMatrixWorld(true)
      model.traverse((node) => {
        if ('isMesh' in node && node.isMesh) {
          node.castShadow = true
          node.receiveShadow = true
        }
      })
      return { ...support, model }
    }),
    [supports, source],
  )
  return (
    <group name="drive-expressway-pillars">
      {pillars.map((pillar) => (
        <group key={pillar.id} position={[pillar.x, 0, pillar.z]} rotation={[0, pillar.yaw, 0]}>
          <primitive object={pillar.model} />
        </group>
      ))}
    </group>
  )
}


/** Repeat the supplied steel bridge module along mapped pedestrian bridge decks. */
function DriveSteelFootbridge({ roads, q }: { roads: ZoneRoad[]; q: number }) {
  const { scene: source } = useGLTF('/assets/drive/imported/structure_steel_pedestrian_footbridge.glb')
  const modules = useMemo(() => {
    const result: { x: number; y: number; z: number; yaw: number; sx: number; sz: number; id: string }[] = []
    for (const road of roads) {
      if (!road.br || road.k !== 'footway') continue
      const points = Array.from({ length: road.p.length / 2 }, (_, i) => ({
        x: road.p[i * 2] / q,
        z: road.p[i * 2 + 1] / q,
        y: (road.e?.[i] ?? 0) / q,
      }))
      let distanceSoFar = 0
      let next = 2.3
      for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i], b = points[i + 1]
        const dx = b.x - a.x, dz = b.z - a.z
        const length = Math.hypot(dx, dz)
        if (length < 0.1) continue
        while (distanceSoFar + length >= next) {
          const t = (next - distanceSoFar) / length
          result.push({
            x: a.x + dx * t,
            y: a.y + (b.y - a.y) * t - 0.25,
            z: a.z + dz * t,
            yaw: Math.atan2(-dz, dx),
            sx: 1,
            sz: Math.max(1, road.w / 1.07),
            id: `${road.n ?? 'footway'}:${Math.round(next)}`,
          })
          next += 4.6
        }
        distanceSoFar += length
      }
    }
    return result
  }, [roads, q])
  const fitted = useMemo(() => {
    const object = clone(source)
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    object.position.set(-center.x, -bounds.min.y, -center.z)
    object.scale.set(4.6 / Math.max(size.x, 0.01), 1, 1)
    object.traverse((node) => {
      if ('isMesh' in node && node.isMesh) {
        node.castShadow = true
        node.receiveShadow = true
      }
    })
    return object
  }, [source])
  return (
    <group name="drive-steel-footbridges">
      {modules.map((part) => (
        <group key={part.id} position={[part.x, part.y, part.z]} rotation={[0, part.yaw, 0]} scale={[part.sx, 1, part.sz]}>
          <primitive object={clone(fitted)} />
        </group>
      ))}
    </group>
  )
}

/** A supplied commuter train staged on the longest mapped rail section at Nairobi station. */
function DriveCommuterTrain({ rails, q }: { rails: ZoneLine[]; q: number }) {
  const { scene: source } = useGLTF('/assets/drive/imported/train_commuter_blue_white_yellow.glb')
  const placement = useMemo(() => {
    let best: { x: number; z: number; yaw: number; length: number } | null = null
    for (const rail of rails) {
      const n = rail.p.length / 2
      let total = 0
      const lengths: number[] = []
      for (let i = 0; i + 1 < n; i++) {
        const d = Math.hypot(rail.p[(i + 1) * 2] - rail.p[i * 2], rail.p[(i + 1) * 2 + 1] - rail.p[i * 2 + 1])
        lengths.push(d); total += d
      }
      if (!best || total > best.length) {
        const target = total * 0.58
        let walked = 0
        for (let i = 0; i < lengths.length; i++) {
          const d = lengths[i]
          if (walked + d >= target && d > 0) {
            const t = (target - walked) / d
            const ax = rail.p[i * 2] / q, az = rail.p[i * 2 + 1] / q
            const bx = rail.p[(i + 1) * 2] / q, bz = rail.p[(i + 1) * 2 + 1] / q
            best = { x: ax + (bx - ax) * t, z: az + (bz - az) * t, yaw: Math.atan2(-(bz - az), bx - ax), length: total }
            break
          }
          walked += d
        }
      }
    }
    return best
  }, [rails, q])
  const model = useMemo(() => {
    const object = clone(source)
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const scaleX = 26 / Math.max(size.x, 0.01)
    const scaleY = 4.2 / Math.max(size.y, 0.01)
    const scaleZ = 3.1 / Math.max(size.z, 0.01)
    object.position.set(-center.x * scaleX, -bounds.min.y * scaleY, -center.z * scaleZ)
    object.scale.set(scaleX, scaleY, scaleZ)
    object.traverse((node) => {
      if ('isMesh' in node && node.isMesh) { node.castShadow = true; node.receiveShadow = true }
    })
    return object
  }, [source])
  if (!placement) return null
  return <group name="drive-commuter-train" position={[placement.x, 0.12, placement.z]} rotation={[0, placement.yaw, 0]}><primitive object={model} /></group>
}
