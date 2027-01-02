/**
 * Talanta Sports City Stadium, drawn.
 *
 * Every triangle here comes from `talantaStadium.ts`, which is where the seat count, the pitch
 * dimensions and the siting are actually decided and tested. This file's job is the other half: turn
 * that data into buffers, instance the repeated things (forty shield ribs, eighty-four perimeter
 * boards, sixty-four floodlight panels — none of them worth a mesh each), and drive the guided tour.
 *
 * Two things about the way it sits in the city are worth knowing before reading the code:
 *
 * - **The plot is cleared for it.** Mapped footprints overlapping the ground are dropped from the
 *   drawn city by `clearedForStadium`, the same way KICC's mapped prism is, so no tower comes through
 *   the canopy. The concourse slab below is what covers the railway-side service roads the plot sits on.
 * - **The tour is a tour, not a camera.** It runs on the same flag-and-curve shape as
 *   `NairobiDroneTour`, and its key comes through `config/controls.ts` → `game/actions.ts`. It used to
 *   be tempting to listen for `KeyT` here; `KeyT` is the map, and the input table test is what stops
 *   that happening twice.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
} from 'three'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { toBufferGeometry } from './geometry/toBufferGeometry'
import {
  BOARD_HEIGHT,
  BOARD_SEGMENTS,
  CHALK,
  FLOODLIGHTS,
  FOOTPRINT,
  GOAL,
  GOAL_LINES,
  MARKINGS,
  PITCH,
  RIBS,
  RIB_LEAN,
  STADIUM,
  TOUR,
  TUNNEL,
  areaBoxes,
  bowlGeometry,
  boardPositions,
  centreCircle,
  centreLine,
  facadeGeometry,
  floodTarget,
  pitchGeometry,
  pitchToWorld,
  penaltyArc,
  ribBeams,
  type MeshArrays,
  type Vec3,
  roundedRectPerimeter,
  roofGeometry,
  skyboxGeometry,
} from './talantaStadium'

/** Beam shapes, once: the shield's edges, the spear, the crossbar and the foot. */
const RIB_BEAMS = ribBeams()

/** `toBufferGeometry` wants typed arrays; the builders keep plain ones so the tests can read them. */
function buffers(mesh: MeshArrays) {
  return {
    positions: new Float32Array(mesh.positions),
    normals: new Float32Array(mesh.normals),
    colors: new Float32Array(mesh.colors),
    indices: new Uint32Array(mesh.indices),
  }
}

/** One geometry from one builder, disposed when the ground unmounts. */
function useGroundGeometry(build: () => MeshArrays) {
  // Every call site hands over a builder from the data module, so `build` is a stable reference and
  // the geometry is built once per mount.
  const geometry = useMemo(() => toBufferGeometry(buffers(build())), [build])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

// ---------------------------------------------------------------- local geometry
//
// The chalk, the goal frames and the ribs are all quads too, but they are quads that only this file
// cares about, so they are built here rather than added to the data module's tested surface.

const WHITE_RGB: readonly number[] = [0.94, 0.95, 0.93]
const STEEL_RGB: readonly number[] = [0.62, 0.64, 0.67]

function pushQuad(
  out: MeshArrays,
  a: Vec3,
  b: Vec3,
  c: Vec3,
  d: Vec3,
  colour: readonly number[],
  normal: Vec3 = [0, 1, 0],
): void {
  const base = out.positions.length / 3
  for (const p of [a, b, c, d]) {
    out.positions.push(p[0], p[1], p[2])
    out.normals.push(normal[0], normal[1], normal[2])
    out.colors.push(colour[0], colour[1], colour[2])
  }
  out.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

/** A flat ribbon along a polyline: the way every line on the turf is drawn. */
function strip(out: MeshArrays, points: readonly number[], width: number, y: number): void {
  const half = width / 2
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i]!
    const az = points[i + 1]!
    const bx = points[i + 2]!
    const bz = points[i + 3]!
    const dx = bx - ax
    const dz = bz - az
    const length = Math.hypot(dx, dz) || 1
    const nx = (-dz / length) * half
    const nz = (dx / length) * half
    pushQuad(
      out,
      [ax + nx, y, az + nz],
      [bx + nx, y, bz + nz],
      [bx - nx, y, bz - nz],
      [ax - nx, y, az - nz],
      CHALK,
    )
  }
}

/** Every line the laws ask for, in pitch metres. */
function chalkGeometry(): MeshArrays {
  const out: MeshArrays = { positions: [], normals: [], colors: [], indices: [] }
  const y = 0.05
  const width = MARKINGS.thickness
  const outline = [
    -PITCH.length / 2,
    -PITCH.width / 2,
    PITCH.length / 2,
    -PITCH.width / 2,
    PITCH.length / 2,
    PITCH.width / 2,
    -PITCH.length / 2,
    PITCH.width / 2,
    -PITCH.length / 2,
    -PITCH.width / 2,
  ]
  strip(out, outline, width, y)
  strip(out, centreLine(), width, y)
  strip(out, centreCircle(), width, y)
  for (const [depth, breadth] of [
    [MARKINGS.penaltyDepth, MARKINGS.penaltyWidth],
    [MARKINGS.sixYardDepth, MARKINGS.sixYardWidth],
  ]) {
    for (const box of areaBoxes(depth, breadth)) strip(out, box, width, y)
  }
  for (const arc of penaltyArc()) strip(out, arc, width, y)
  // The spots: a small cross is legible from the stands, a dot is not.
  for (const side of [1, -1]) {
    const x = side * MARKINGS.penaltySpot
    strip(out, [x - 0.4, 0, x + 0.4, 0], width, y)
    strip(out, [x, -0.4, x, 0.4], width, y)
  }
  for (const corner of [
    [-PITCH.length / 2, -PITCH.width / 2],
    [PITCH.length / 2, -PITCH.width / 2],
    [PITCH.length / 2, PITCH.width / 2],
    [-PITCH.length / 2, PITCH.width / 2],
  ]) {
    const arc: number[] = []
    for (let i = 0; i <= 6; i++) {
      const angle = (i / 6) * (Math.PI / 2)
      const sx = corner[0] === -PITCH.length / 2 ? 1 : -1
      const sz = corner[1] === -PITCH.width / 2 ? 1 : -1
      arc.push(
        corner[0] + sx * Math.cos(angle) * MARKINGS.cornerArc,
        corner[1] + sz * Math.sin(angle) * MARKINGS.cornerArc,
      )
    }
    strip(out, arc, width, y)
  }
  return out
}

/** A box of six quads, for goalposts and crossbars. */
function bar(
  out: MeshArrays,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
): void {
  const face: Vec3[] = [
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ]
  const hx = sx / 2
  const hy = sy / 2
  const hz = sz / 2
  const corners: Vec3[] = [
    [x - hx, y - hy, z + hz],
    [x + hx, y - hy, z + hz],
    [x + hx, y + hy, z + hz],
    [x - hx, y + hy, z + hz],
    [x - hx, y - hy, z - hz],
    [x + hx, y - hy, z - hz],
    [x + hx, y + hy, z - hz],
    [x - hx, y + hy, z - hz],
  ]
  const quads: [number, number, number, number][] = [
    [4, 5, 6, 7],
    [1, 0, 3, 2],
    [5, 1, 2, 6],
    [0, 4, 7, 3],
    [3, 2, 6, 7],
    [0, 1, 5, 4],
  ]
  quads.forEach(([a, b, c, d], index) => {
    pushQuad(out, corners[a]!, corners[b]!, corners[c]!, corners[d]!, WHITE_RGB, face[index]!)
  })
}

/** The two goals: frames in white, and the net as its own see-through mesh. */
function goalGeometry(): MeshArrays {
  const out: MeshArrays = { positions: [], normals: [], colors: [], indices: [] }
  const post = 0.12
  for (const line of GOAL_LINES) {
    const back = line + Math.sign(line) * GOAL.depth
    for (const side of [-1, 1]) {
      bar(out, line, GOAL.height / 2, (side * GOAL.width) / 2, post, GOAL.height, post)
      bar(
        out,
        back,
        GOAL.height * 0.55,
        (side * GOAL.width) / 2,
        post * 0.7,
        GOAL.height * 0.9,
        post * 0.7,
      )
    }
    bar(out, line, GOAL.height, 0, post, post, GOAL.width + post * 2)
    // The shallow top the net hangs from.
    bar(out, (line + back) / 2, GOAL.height * 0.98, 0, GOAL.depth * 0.5, post * 0.6, GOAL.width)
  }
  return out
}

function netGeometry(): MeshArrays {
  const out: MeshArrays = { positions: [], normals: [], colors: [], indices: [] }
  const up: Vec3 = [0, 0, 1]
  for (const line of GOAL_LINES) {
    const back = line + Math.sign(line) * GOAL.depth
    const w = GOAL.width / 2
    // Back panel and two sides, one quad each, drawn from inside so they catch the floodlights.
    pushQuad(
      out,
      [back, 0, -w],
      [back, 0, w],
      [back, GOAL.height * 0.92, w],
      [back, GOAL.height * 0.92, -w],
      WHITE_RGB,
      up,
    )
    for (const side of [-1, 1]) {
      pushQuad(
        out,
        [line, 0, side * w],
        [back, 0, side * w],
        [back, GOAL.height * 0.92, side * w],
        [line, GOAL.height * 0.92, side * w],
        WHITE_RGB,
        [side, 0, 0],
      )
    }
  }
  return out
}

/**
 * One rib, in rib-local metres: outward is +x, up is +y.
 *
 * The shield is the pair of curved edges the module describes; the spear is the straight blade behind
 * it. Beams are flat ribbons with thickness, which is what a welded diagrid actually is.
 */
function ribGeometry(): MeshArrays {
  const out: MeshArrays = { positions: [], normals: [], colors: [], indices: [] }
  for (const beam of RIB_BEAMS) {
    const dx = beam.to[0] - beam.from[0]
    const dy = beam.to[1] - beam.from[1]
    const length = Math.hypot(dx, dy) || 1
    const nx = (-dy / length) * (beam.width / 2)
    const ny = (dx / length) * (beam.width / 2)
    // The shield is crimson, the spear and the feet are steel: two colours per rib, which is what
    // a welded diagrid painted in the national colours actually looks like.
    const colour = beam.crimson ? CRIMSON_BEAM : STEEL_RGB
    const front: Vec3 = [0, 0, 1]
    const back: Vec3 = [0, 0, -1]
    const a: Vec3 = [beam.from[0] + nx, beam.from[1] + ny, beam.from[2]]
    const b: Vec3 = [beam.to[0] + nx, beam.to[1] + ny, beam.to[2]]
    const c: Vec3 = [beam.to[0] - nx, beam.to[1] - ny, beam.to[2]]
    const d: Vec3 = [beam.from[0] - nx, beam.from[1] - ny, beam.from[2]]
    pushQuad(out, a, b, c, d, colour, front)
    pushQuad(out, d, c, b, a, colour, back)
  }
  return out
}

const CRIMSON_BEAM: readonly number[] = [0.76, 0.08, 0.18]

// ---------------------------------------------------------------- the ground

/**
 * The venue: bowl, skin, skybox band, canopy, turf, chalk, goals, ribs, boards and lights.
 *
 * Six meshes for the surfaces that are each one continuous ruled shell, three instanced meshes for the
 * things that repeat, and one slab to stand it all on. Nothing here is per-seat geometry — sixty
 * thousand seats are a colour pattern on a slope, which is how a crowd actually reads from the pitch.
 */
export function TalantaStadium() {
  const bowl = useGroundGeometry(bowlGeometry)
  const skin = useGroundGeometry(facadeGeometry)
  const boxes = useGroundGeometry(skyboxGeometry)
  const canopy = useGroundGeometry(roofGeometry)
  const turf = useGroundGeometry(pitchGeometry)
  const chalk = useGroundGeometry(chalkGeometry)
  const frames = useGroundGeometry(goalGeometry)
  const nets = useGroundGeometry(netGeometry)

  const rib = useMemo(() => toBufferGeometry(buffers(ribGeometry())), [])
  const boardsAt = useMemo(() => boardPositions(), [])
  // Panel width: the ring the boards stand on, divided into BOARD_SEGMENTS, with a gap so the seams
  // read as seams. One geometry, scaled per instance, is all eighty-four boards need.
  const panel = useMemo(() => {
    const field = {
      x: PITCH.length / 2 + PITCH.runoff + 1.6,
      z: PITCH.width / 2 + PITCH.runoff + 1.6,
    }
    return (roundedRectPerimeter(field.x, field.z, 12) / BOARD_SEGMENTS) * 0.86
  }, [])
  const boards = useMemo(() => new PlaneGeometry(1, BOARD_HEIGHT), [])
  const lamps = useMemo(() => new BoxGeometry(1.6, 0.5, 0.3), [])
  const ribMesh = useRef<InstancedMesh>(null)
  const boardMesh = useRef<InstancedMesh>(null)
  const lampMesh = useRef<InstancedMesh>(null)
  const night = useRef(0)

  useEffect(
    () => () => {
      rib.dispose()
      boards.dispose()
      lamps.dispose()
    },
    [rib, boards, lamps],
  )

  const seatMaterial = useMemo(
    () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.04 }),
    [],
  )
  const concreteMaterial = useMemo(
    () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide }),
    [],
  )
  const glassMaterial = useMemo(
    () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.7 }),
    [],
  )
  const boardMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: new Color('#0a0c12'),
        emissive: new Color('#f2f4f8'),
        emissiveIntensity: 0.5,
        side: DoubleSide,
      }),
    [],
  )
  const netMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: new Color('#e8eae6'),
        roughness: 0.9,
        transparent: true,
        opacity: 0.34,
        side: DoubleSide,
      }),
    [],
  )
  const ribMaterial = useMemo(
    () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 }),
    [],
  )
  const lampMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: new Color('#1b1e26'),
        emissive: new Color('#fff6df'),
        emissiveIntensity: 1.2,
      }),
    [],
  )
  useEffect(
    () => () =>
      [
        seatMaterial,
        concreteMaterial,
        glassMaterial,
        boardMaterial,
        lampMaterial,
        netMaterial,
        ribMaterial,
      ].forEach((material) => material.dispose()),
    [
      seatMaterial,
      concreteMaterial,
      glassMaterial,
      boardMaterial,
      lampMaterial,
      netMaterial,
      ribMaterial,
    ],
  )

  // Ribs, boards and lamps: one Object3D to compose matrices with, filled once.
  useLayoutEffect(() => {
    const node = new Object3D()
    if (ribMesh.current) {
      RIBS.forEach((rib, i) => {
        node.position.set(rib.x, 0, rib.z)
        node.rotation.set(0, rib.yaw, -RIB_LEAN)
        node.updateMatrix()
        ribMesh.current!.setMatrixAt(i, node.matrix)
        ribMesh.current!.setColorAt(i, rib.crimson ? CRIMSON_RIB : PALE_RIB)
      })
      ribMesh.current.instanceMatrix.needsUpdate = true
      if (ribMesh.current.instanceColor) ribMesh.current.instanceColor.needsUpdate = true
    }
    if (boardMesh.current) {
      boardsAt.forEach((board, i) => {
        node.position.set(board.x, BOARD_HEIGHT / 2, board.z)
        node.rotation.set(0, board.yaw, 0)
        node.scale.set(panel, 1, 1)
        node.updateMatrix()
        boardMesh.current!.setMatrixAt(i, node.matrix)
      })
      boardMesh.current.instanceMatrix.needsUpdate = true
    }
    if (lampMesh.current) {
      FLOODLIGHTS.forEach((light, i) => {
        const aim = floodTarget(light)
        node.position.set(light.x, light.y, light.z)
        // Forward is −z in this repo, so the yaw is the bearing to the aim point, turned round.
        node.rotation.set(-0.5, Math.atan2(-(aim.x - light.x), -(aim.z - light.z)), 0)
        node.scale.set(1, 1, 1)
        node.updateMatrix()
        lampMesh.current!.setMatrixAt(i, node.matrix)
      })
      lampMesh.current.instanceMatrix.needsUpdate = true
    }
  }, [boardsAt, panel])

  // At night the boards and the ring come up, and the bowl stops reading as a model.
  useFrame((_, delta) => {
    const wanted = runtime.night
    night.current += (wanted - night.current) * Math.min(1, delta * 2)
    boardMaterial.emissiveIntensity = 0.35 + night.current * 1.6
    lampMaterial.emissiveIntensity = 0.5 + night.current * 2.4
  })

  return (
    // Raised 12 cm off the map: the plot is railway-side service land, and the mapped carriageways are
    // still drawn across it. The slab then reads as the concourse sitting over its own streets, which is
    // what a ground like this is, instead of a pitch growing through a road.
    <group name="talanta-stadium" position={[STADIUM.x, 0.12, STADIUM.z]}>
      <mesh
        material={concreteMaterial}
        receiveShadow
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.02, 0]}
      >
        <planeGeometry args={[(FOOTPRINT.x + 6) * 2, (FOOTPRINT.z + 6) * 2]} />
      </mesh>
      <mesh geometry={bowl} material={seatMaterial} castShadow receiveShadow />
      <mesh geometry={skin} material={concreteMaterial} castShadow />
      <mesh geometry={boxes} material={glassMaterial} />
      <mesh geometry={canopy} material={concreteMaterial} castShadow />
      <mesh geometry={turf} material={seatMaterial} receiveShadow />
      <mesh geometry={chalk} material={seatMaterial} />
      <mesh geometry={frames} material={seatMaterial} />
      <mesh geometry={nets} material={netMaterial} />
      <instancedMesh ref={ribMesh} args={[rib, ribMaterial, RIBS.length]} castShadow />
      <instancedMesh ref={boardMesh} args={[boards, boardMaterial, boardsAt.length]} />
      <instancedMesh ref={lampMesh} args={[lamps, lampMaterial, FLOODLIGHTS.length]} />
      {/* The dugouts, on the touchline the tunnel opens onto. */}
      {[-18, 18].map((x) => (
        <mesh key={x} material={concreteMaterial} position={[x, 0.7, TUNNEL.z - 2]} castShadow>
          <boxGeometry args={[12, 1.4, 2.4]} />
        </mesh>
      ))}
    </group>
  )
}

const CRIMSON_RIB = new Color('#b3121f')
const PALE_RIB = new Color('#efece4')

/**
 * The guided tour: street, ribs, gate, tunnel, turf, canopy.
 *
 * `TOUR.stops` is data in the stadium module — so the route is testable — and this is the same shape as
 * the drone tour: a curve, a look-at curve, a lerp, and a bail-out the moment the player takes control.
 * The camera is handed the pitch-relative stops through `pitchToWorld`, so the tour is correct whatever
 * `STADIUM_YAW` says.
 */
export function TalantaGroundTour() {
  const active = useGame((state) => state.groundTourActive)
  const progress = useRef(0)
  const look = useRef(new Vector3())
  const path = useMemo(
    () =>
      new CatmullRomCurve3(
        TOUR.stops.map((stop) => at(stop.camera)),
        false,
        'catmullrom',
        0.4,
      ),
    [],
  )
  const targets = useMemo(
    () =>
      new CatmullRomCurve3(
        TOUR.stops.map((stop) => at(stop.target)),
        false,
        'catmullrom',
        0.4,
      ),
    [],
  )

  useFrame(({ camera }, delta) => {
    if (!active || useGame.getState().phase !== 'playing') return
    if (runtime.flight || runtime.driving >= 0 || runtime.ride) {
      useGame.getState().setGroundTourActive(false)
      return
    }
    const dt = Math.min(delta, 0.1)
    progress.current = Math.min(1, progress.current + dt / TOUR.seconds)
    // Ease in and out of the ends, because the curve is open: a hard stop at the top of the canopy is
    // the one thing a tour like this should not do.
    const eased = 0.5 - Math.cos(progress.current * Math.PI) * 0.5
    const position = path.getPointAt(Math.min(0.9999, Math.max(0.0001, eased)))
    camera.position.lerp(position, 1 - Math.exp(-dt * 2.6))
    look.current.lerp(
      targets.getPointAt(Math.min(0.9999, Math.max(0.0001, eased))),
      1 - Math.exp(-dt * 2.2),
    )
    camera.lookAt(look.current)
    if (progress.current >= 1) useGame.getState().setGroundTourActive(false)
  })
  return null
}

/** A tour point, in world metres: pitch-relative x/z out through the stadium's rotation. */
function at(point: Vec3): Vector3 {
  const world = pitchToWorld(point[0], point[2])
  return new Vector3(world.x, point[1], world.z)
}
