/** Background traffic follows the mapped road graph with approximate solid boxes. */
import { useFrame } from '@react-three/fiber'
import { useBeforePhysicsStep, useRapier } from '@react-three/rapier'
import type { Collider } from '@dimforge/rapier3d-compat'
import { useEffect, useMemo, useRef } from 'react'
import {
  BufferGeometry,
  BoxGeometry,
  CanvasTexture,
  MeshLambertMaterial,
  MeshBasicMaterial,
  PlaneGeometry,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  CapsuleGeometry,
  Matrix4,
  Quaternion,
  Vector3,
  Euler,
} from 'three'
import { honkAt, updateEngines } from '../../audio/ambience'
import { FLEET_MODELS } from '../../assets3d/fleetModels'
import { useModels } from '../../assets3d/parts'
import { LIVERIES, VEHICLES } from '../../config/vehicles'
import { useGame, useQuality } from '../../state/gameStore'
import { runtime } from '../../state/runtime'
import type { LoadedZone } from '../../world/zone/loadZone'
import { buildVehicleModel, buildWheelGeometry } from '../models/vehicleModels'
import { fitModel } from '../view/modelFit'
import { createVehicleMaterial, createWheelMaterial } from '../view/vehicleMaterials'
import { TRAFFIC_KINDS, buildRoadGraph, makeTraffic, trafficPose, type TrafficAgent } from './graph'
import { findCrossings, type Crossing } from './crossings'
import { signalCrossings } from './signals'
import { TrafficSimulation } from './simulation'
import {
  clearRestart,
  createTrafficCollider,
  placeTrafficCollider,
  vehicleAhead,
} from './colliders'

const KINDS = TRAFFIC_KINDS
const RANGE = { low: 120, medium: 180, high: 240 }

/** Choose only supplied GLBs for ambient traffic; patrol agents get marked police models. */
function trafficModelIndex(agent: TrafficAgent): number {
  const police = agent.patrol === true
  const candidates = FLEET_MODELS.flatMap((entry, index) => {
    if (entry.kind !== agent.kind) return []
    if (entry.name.startsWith('police_') !== police) return []
    return Array.from({ length: entry.weight }, () => index)
  })
  return candidates.length ? candidates[(agent.seed * 7 + 3) % candidates.length] : -1
}

/**
 * Junction discovery walks every pair of nearby roads (about a fifth of a second for the
 * CBD), and it only depends on the map, so it is done once per zone and shared by every
 * simulation, remount and zone reload.
 */
const junctionCache = new WeakMap<object, Crossing[]>()
function crossingsFor(zone: LoadedZone): Crossing[] {
  const cached = junctionCache.get(zone.file)
  if (cached) return cached
  const found = findCrossings(buildRoadGraph(zone.file))
  junctionCache.set(zone.file, found)
  return found
}

export function Traffic({ zone, start }: { zone: LoadedZone; start: { x: number; z: number } }) {
  const quality = useQuality()
  const uploaded = useModels(FLEET_MODELS)
  const { world, rapier } = useRapier()
  const colliders = useRef<Collider[]>([])
  const group = useRef<import('three').Group>(null)
  const scene = useMemo(() => {
    const buildingAt = (x: number, z: number) => zone.index.buildingAt(x, z)
    const graph = buildRoadGraph(zone.file, buildingAt)
    const agents = makeTraffic(graph, start, undefined, buildingAt)
    const agentModels = agents.map(trafficModelIndex)
    const dressed = FLEET_MODELS.map((entry, index) => {
      const spec = VEHICLES[entry.kind]
      const source = uploaded[index]
      // The same fit the parked fleet wears, so an ambient car of a given model has its roof
      // on its collision box exactly where the parked one does: view/modelFit.ts.
      const fit = fitModel(source.size, spec, entry.scale ?? 1)
      const meshes = source.parts.map(({ geometry, material }) => {
        const mesh = new InstancedMesh(geometry, material, Math.max(1, agents.length))
        mesh.count = 0
        mesh.frustumCulled = false
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.name = `ambient:${entry.name}`
        return mesh
      })
      return { entry, fit, meshes, count: 0 }
    })
    const crossings = crossingsFor(zone)
    const signalised = signalCrossings(zone.file, graph, crossings)
    const simulation = new TrafficSimulation(graph, agents, { signalised })
    const material = createVehicleMaterial(),
      wheelMaterial = createWheelMaterial(),
      wheel = buildWheelGeometry()
    const bodies = KINDS.map((kind) => {
      const model = buildVehicleModel(kind)
      const geo = new BufferGeometry()
      for (const key of Object.keys(model.body.attributes))
        geo.setAttribute(key, model.body.attributes[key])
      geo.setIndex(model.body.index)
      geo.setAttribute(
        'lamps',
        new InstancedBufferAttribute(new Float32Array(agents.length * 2), 2),
      )
      geo.setAttribute(
        'livery',
        new InstancedBufferAttribute(new Float32Array(agents.length * 4), 4),
      )
      const mesh = new InstancedMesh(geo, material, agents.length)
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(agents.length * 3), 3)
      mesh.count = 0
      mesh.frustumCulled = false
      return { model, geo, mesh }
    })
    const signCanvas = document.createElement('canvas')
    signCanvas.width = 128
    signCanvas.height = 48
    const ctx = signCanvas.getContext('2d')!
    ctx.fillStyle = '#153463'
    ctx.fillRect(0, 0, 128, 48)
    ctx.fillStyle = 'white'
    ctx.font = 'bold 30px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('POLICE', 64, 24)
    const signTexture = new CanvasTexture(signCanvas)
    const patrolParts = [
      {
        name: 'police-lightbar-red',
        geometry: new BoxGeometry(0.42, 0.12, 0.2),
        material: new MeshLambertMaterial({
          color: '#df2434',
          emissive: '#8b0012',
          emissiveIntensity: 0.7,
        }),
        x: -0.24,
        y: 1.53,
        z: 0,
      },
      {
        name: 'police-lightbar-blue',
        geometry: new BoxGeometry(0.42, 0.12, 0.2),
        material: new MeshLambertMaterial({
          color: '#2588ff',
          emissive: '#003a9a',
          emissiveIntensity: 0.7,
        }),
        x: 0.24,
        y: 1.53,
        z: 0,
      },
      {
        name: 'police-door-marking-left',
        geometry: new PlaneGeometry(0.78, 0.2),
        material: new MeshBasicMaterial({ map: signTexture, side: 2 }),
        x: -0.89,
        y: 0.93,
        z: 0.02,
        yaw: -Math.PI / 2,
      },
      {
        name: 'police-door-marking-right',
        geometry: new PlaneGeometry(0.78, 0.2),
        material: new MeshBasicMaterial({ map: signTexture, side: 2 }),
        x: 0.89,
        y: 0.93,
        z: 0.02,
        yaw: Math.PI / 2,
      },
    ].map((part) => ({
      ...part,
      mesh: new InstancedMesh(part.geometry, part.material, agents.length),
    }))
    for (const part of patrolParts) {
      part.mesh.count = 0
      part.mesh.frustumCulled = false
      part.mesh.name = part.name
    }
    const wheels = new InstancedMesh(wheel, wheelMaterial, agents.length * 4)
    wheels.count = 0
    wheels.frustumCulled = false
    // Small articulated-looking crowd figures at stage stops: a pair alights, then four board.
    const passengers = new InstancedMesh(
      new CapsuleGeometry(0.18, 0.62, 3, 6),
      new MeshLambertMaterial({ color: '#d7a96b' }),
      agents.length * 6,
    )
    passengers.count = 0
    passengers.frustumCulled = false
    passengers.name = 'stage-passengers-boarding-alighting'
    return {
      graph,
      agents,
      simulation,
      material,
      wheelMaterial,
      wheel,
      bodies,
      dressed,
      agentModels,
      wheelSpin: new Float32Array(agents.length),
      wheels,
      passengers,
      patrolParts,
      signTexture,
    }
  }, [zone, start, uploaded])
  useEffect(() => {
    const root = group.current
    for (const b of scene.bodies) root?.add(b.mesh)
    for (const body of scene.dressed) for (const mesh of body.meshes) root?.add(mesh)
    root?.add(scene.wheels)
    root?.add(scene.passengers)
    for (const part of scene.patrolParts) root?.add(part.mesh)
    return () => {
      for (const part of scene.patrolParts) {
        root?.remove(part.mesh)
        part.mesh.dispose()
        part.geometry.dispose()
        part.material.dispose()
      }
      scene.signTexture.dispose()
      for (const body of scene.dressed) {
        for (const mesh of body.meshes) {
          root?.remove(mesh)
          mesh.dispose()
        }
      }
      for (const b of scene.bodies) {
        root?.remove(b.mesh)
        b.mesh.dispose()
        b.geo.dispose()
        b.model.body.dispose()
      }
      root?.remove(scene.wheels)
      root?.remove(scene.passengers)
      scene.passengers.geometry.dispose()
      scene.passengers.material.dispose()
      scene.passengers.dispose()
      scene.wheels.dispose()
      scene.wheel.dispose()
      scene.material.dispose()
      scene.wheelMaterial.dispose()
    }
  }, [scene])
  useEffect(() => {
    colliders.current = scene.agents.map((agent) =>
      createTrafficCollider(
        world,
        rapier,
        agent,
        trafficPose(scene.graph.edges[agent.edge], agent.progress),
      ),
    )
    return () => {
      for (const collider of colliders.current) world.removeCollider(collider, true)
      colliders.current = []
    }
  }, [scene, world, rapier])
  useBeforePhysicsStep(() => {
    scene.agents.forEach((agent, i) => {
      const collider = colliders.current[i]
      if (collider)
        placeTrafficCollider(
          collider,
          agent,
          trafficPose(scene.graph.edges[agent.edge], agent.progress),
        )
    })
  })
  const tools = useMemo(
    () => ({
      matrix: new Matrix4(),
      local: new Matrix4(),
      root: new Matrix4(),
      position: new Vector3(),
      scale: new Vector3(),
      rotation: new Quaternion(),
      euler: new Euler(),
      color: new Color(),
    }),
    [],
  )
  useFrame(({ camera }, delta) => {
    const playing = useGame.getState().phase === 'playing'
    if (playing) runtime.trafficTime += Math.min(delta, 0.05)
    const policeFlash = Math.sin(runtime.trafficTime * 18) > 0
    for (const part of scene.patrolParts) {
      const material = part.material
      if (!(material instanceof MeshLambertMaterial)) continue
      if (part.name === 'police-lightbar-red') material.emissiveIntensity = policeFlash ? 1.8 : 0.08
      if (part.name === 'police-lightbar-blue')
        material.emissiveIntensity = policeFlash ? 0.08 : 1.8
    }
    const counts = [0, 0, 0, 0]
    for (const body of scene.dressed) body.count = 0
    let wheelCount = 0,
      patrolCount = 0,
      passengerCount = 0
    // Candidates for an engine note: the nearest handful, gathered while drawing them.
    const heard: { id: number; x: number; z: number; speed: number; kind: string }[] = []
    const { matrix, local, root, position, scale, rotation, euler, color } = tools
    // Collect physical obstacles before advancing anyone, then arbitrate all shared
    // junctions from the same snapshot instead of giving the first rendered car priority.
    if (playing) {
      const blocked = new Set<TrafficAgent>()
      scene.agents.forEach((agent, i) => {
        const pose = trafficPose(scene.graph.edges[agent.edge], agent.progress)
        const distance = Math.hypot(runtime.player.x - pose.x, runtime.player.z - pose.z)
        const collider = colliders.current[i]
        if (
          distance < 7 ||
          (distance < 180 && collider && vehicleAhead(world, rapier, collider, agent, pose))
        )
          blocked.add(agent)
      })
      scene.simulation.step(Math.min(delta, 0.05), runtime.trafficTime, blocked, (agent, pose) => {
        // Restart outside the camera's largest draw radius, not on a parked/driven car.
        if (
          Math.hypot(runtime.player.x - pose.x, runtime.player.z - pose.z) < 260 ||
          Math.hypot(camera.position.x - pose.x, camera.position.z - pose.z) < 260
        )
          return false
        const collider = colliders.current[scene.agents.indexOf(agent)]
        return !!collider && clearRestart(world, rapier, collider, agent, pose)
      })
    }
    for (const agent of scene.agents) {
      const edge = scene.graph.edges[agent.edge]
      const pose = trafficPose(edge, agent.progress)
      if (
        (pose.x - camera.position.x) ** 2 + (pose.z - camera.position.z) ** 2 >
        RANGE[quality] ** 2
      )
        continue
      const agentIndex = scene.agents.indexOf(agent)
      scene.wheelSpin[agentIndex] +=
        (agent.speed / Math.max(VEHICLES[agent.kind].wheelRadius, 0.05)) * Math.min(delta, 0.05)
      const k = KINDS.indexOf(agent.kind),
        body = scene.bodies[k],
        modelIndex = scene.agentModels[agentIndex],
        slot = modelIndex < 0 ? counts[k]++ : -1,
        spec = VEHICLES[agent.kind]
      heard.push({
        // The agent's seed is stable for the life of the simulation, which is all the
        // mixer needs to tell one voice from another.
        id: agent.seed,
        x: pose.x,
        z: pose.z,
        speed: agent.speed,
        kind: agent.kind,
      })
      if (agent.horn) {
        // One-shot: a matatu has pulled up at a stage.
        agent.horn = false
        honkAt(
          pose.x,
          pose.z,
          agent.kind === 'matatu' || agent.kind === 'nganya' ? 'matatu' : 'car',
        )
      }
      root.compose(
        position.set(pose.x, 0, pose.z),
        rotation.setFromEuler(euler.set(0, pose.yaw, 0)),
        scale.set(1, 1, 1),
      )
      if (modelIndex >= 0) {
        const uploadedBody = scene.dressed[modelIndex]
        const dressedRoot = matrix.multiplyMatrices(root, uploadedBody.fit)
        const dressedSlot = uploadedBody.count++
        for (const mesh of uploadedBody.meshes) mesh.setMatrixAt(dressedSlot, dressedRoot)
      } else {
        body.mesh.setMatrixAt(slot, root)
      }
      if ((agent.kind === 'matatu' || agent.kind === 'nganya') && agent.stopped && agent.wait > 0) {
        const phase = 1 - agent.wait / 8
        const rightX = Math.cos(pose.yaw),
          rightZ = -Math.sin(pose.yaw)
        const forwardX = -Math.sin(pose.yaw),
          forwardZ = -Math.cos(pose.yaw)
        const putPassenger = (side: number, forward: number, t: number, boarding: boolean) => {
          const doorX = pose.x + rightX * side * (spec.width / 2 + 0.22) + forwardX * forward
          const doorZ = pose.z + rightZ * side * (spec.width / 2 + 0.22) + forwardZ * forward
          const curbX = pose.x + rightX * side * (spec.width / 2 + 1.6) + forwardX * forward
          const curbZ = pose.z + rightZ * side * (spec.width / 2 + 1.6) + forwardZ * forward
          const blend = boarding ? 1 - t : t
          const x = curbX + (doorX - curbX) * blend
          const z = curbZ + (doorZ - curbZ) * blend
          local.compose(
            position.set(x, 0.53, z),
            rotation.setFromEuler(euler.set(0, pose.yaw, 0)),
            scale.set(1, 1, 1),
          )
          scene.passengers.setMatrixAt(passengerCount++, local)
        }
        // Passengers leave first, then the waiting queue boards through the passenger door.
        if (phase < 0.34) {
          for (let n = 0; n < 2; n++)
            putPassenger(1, -0.45 + n * 0.9, Math.min(1, phase / 0.34), false)
        } else if (phase < 0.98) {
          for (let n = 0; n < 4; n++)
            putPassenger(1, -1.2 + n * 0.8, Math.min(1, (phase - 0.34) / 0.64), true)
        }
      }
      const livery = agent.patrol
        ? { base: '#e9edf1', accent: '#143766', pattern: 3 }
        : LIVERIES[agent.kind][agent.seed % LIVERIES[agent.kind].length]
      if (slot >= 0) {
        body.mesh.setColorAt(slot, color.set(livery.base))
        const a = body.geo.getAttribute('livery') as InstancedBufferAttribute
        color.set(livery.accent)
        a.setXYZW(slot, color.r, color.g, color.b, livery.pattern)
      }
      if (agent.patrol) {
        for (const part of scene.patrolParts) {
          local.compose(
            position.set(part.x, part.y, part.z),
            rotation.setFromEuler(euler.set(0, part.yaw ?? 0, 0)),
            scale.set(1, 1, 1),
          )
          matrix.multiplyMatrices(root, local)
          part.mesh.setMatrixAt(patrolCount, matrix)
        }
        patrolCount++
      }
      for (const mount of body.model.wheels) {
        local.compose(
          position.set(mount.x, spec.wheelRadius, -mount.forward),
          rotation.setFromEuler(euler.set(-scene.wheelSpin[agentIndex], 0, 0)),
          scale.set(spec.wheelWidth, spec.wheelRadius * 2, spec.wheelRadius * 2),
        )
        matrix.multiplyMatrices(root, local)
        scene.wheels.setMatrixAt(wheelCount++, matrix)
      }
    }
    for (const body of scene.dressed) {
      for (const mesh of body.meshes) {
        mesh.count = body.count
        mesh.instanceMatrix.needsUpdate = true
      }
    }
    for (let i = 0; i < KINDS.length; i++) {
      const b = scene.bodies[i]
      b.mesh.count = counts[i]
      b.mesh.instanceMatrix.needsUpdate = true
      if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true
      b.geo.getAttribute('livery').needsUpdate = true
    }
    for (const part of scene.patrolParts) {
      part.mesh.count = patrolCount
      part.mesh.instanceMatrix.needsUpdate = true
    }
    scene.wheels.count = wheelCount
    scene.wheels.instanceMatrix.needsUpdate = true
    scene.passengers.count = passengerCount
    scene.passengers.instanceMatrix.needsUpdate = true
    // Only the nearest few get an engine: a dozen at once is a din, not a city.
    if (heard.length) {
      heard.sort(
        (a, b) =>
          (a.x - runtime.player.x) ** 2 +
          (a.z - runtime.player.z) ** 2 -
          ((b.x - runtime.player.x) ** 2 + (b.z - runtime.player.z) ** 2),
      )
      updateEngines(heard.slice(0, 8))
    } else updateEngines([])
  }, -25)
  return <group ref={group} name="ambient-traffic" />
}
