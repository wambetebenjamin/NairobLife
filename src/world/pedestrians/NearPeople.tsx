/** The pedestrians nearest the camera, drawn as the uploaded characters. */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, type RefObject } from 'react'
import { Group } from 'three'
import {
  createCharacter,
  HEIGHTS,
  STAND,
  useCharacterSources,
  type Character,
} from '../../assets3d/character'
import { useGame } from '../../state/gameStore'
import { armCarry, idlePose, rolePose, strideLength, walkPose, type Body } from './body'
import { pedestrianPose, type WalkingPath } from './paths'

const NEAR_RANGE = 45

export function NearPeople({
  paths,
  bodies,
  elapsed,
  near,
  count,
  reactionTime,
  recoilX,
  recoilZ,
  reactionYaw,
}: {
  paths: WalkingPath[]
  bodies: Body[]
  elapsed: RefObject<number>
  near: RefObject<Set<number>>
  count: number
  reactionTime: RefObject<Float32Array>
  recoilX: RefObject<Float32Array>
  recoilZ: RefObject<Float32Array>
  reactionYaw: RefObject<Float32Array>
}) {
  const sources = useCharacterSources()
  const group = useMemo(() => new Group(), [])
  const made = useMemo(() => new Map<number, Character>(), [])
  const tread = useMemo(() => new Map<number, number>(), [])
  const moveBlend = useMemo(() => new Map<number, number>(), [])

  useEffect(() => {
    const chosen = near.current
    return () => {
      made.clear()
      chosen.clear()
      group.clear()
    }
  }, [paths, sources, group, made, near])

  useFrame(({ camera }, delta) => {
    if (useGame.getState().phase === 'menu') return
    const t = elapsed.current
    const closest: [number, number][] = []
    for (let i = 0; i < paths.length; i++) {
      const p = pedestrianPose(paths[i], t)
      const d = (p.x - camera.position.x) ** 2 + (p.z - camera.position.z) ** 2
      if (d < NEAR_RANGE ** 2) closest.push([d, i])
    }
    closest.sort((a, b) => a[0] - b[0])
    const chosen = near.current
    chosen.clear()
    for (const [, i] of closest.slice(0, count)) chosen.add(i)
    for (const [i, person] of made) if (!chosen.has(i)) person.root.visible = false

    for (const i of chosen) {
      const path = paths[i]
      const kind = i % sources.length
      let person = made.get(i)
      if (!person) {
        person = createCharacter(sources[kind], HEIGHTS[kind])
        made.set(i, person)
        group.add(person.root)
      }
      const basePose = pedestrianPose(path, t)
      const pose = {
        ...basePose,
        x: basePose.x + recoilX.current[i],
        z: basePose.z + recoilZ.current[i],
        yaw: reactionTime.current[i] > 0 ? reactionYaw.current[i] : basePose.yaw,
      }
      // The pose's speed, not the path's: a route that turns a corner is walked slower through
      // the corner, and the stride the character takes has to slow with it or the feet run on
      // the spot while the body eases.
      const walked = (tread.get(i) ?? 0) + pose.speed * Math.min(delta, 0.05)
      tread.set(i, walked)
      const reacting = reactionTime.current[i] > 0
      const targetMove = pose.walking && !reacting ? 1 : 0
      const blend = moveBlend.get(i) ?? 0
      const eased = blend + (targetMove - blend) * (1 - Math.exp(-Math.min(delta, 0.05) / 0.18))
      moveBlend.set(i, eased)
      const idle = idlePose(t + path.seed * 3.1, bodies[i].stance)
      const walking = walkPose(walked / strideLength(pose.speed), pose.speed, armCarry(path.seed))
      const mix = (a: number, b: number) => a + (b - a) * eased
      const mixed = {
        thighL: mix(idle.thighL, walking.thighL),
        thighR: mix(idle.thighR, walking.thighR),
        kneeL: mix(idle.kneeL, walking.kneeL),
        kneeR: mix(idle.kneeR, walking.kneeR),
        armL: mix(idle.armL, walking.armL),
        armR: mix(idle.armR, walking.armR),
        elbowL: mix(idle.elbowL, walking.elbowL),
        elbowR: mix(idle.elbowR, walking.elbowR),
        bob: mix(idle.bob, walking.bob),
        twist: mix(idle.twist, walking.twist),
        lean: mix(idle.lean, walking.lean),
        headYaw: idle.headYaw ?? walking.headYaw,
        armTiltL: idle.armTiltL,
        armTiltR: idle.armTiltR,
      }
      const gait = rolePose(mixed, path.role, t + path.seed * 3.1)
      const expressive = path.role === 'hailer' || path.role === 'vendor'
      person.setExpression(expressive ? 'smile' : eased > 0.58 ? 'focused' : 'neutral')
      person.root.visible = true
      person.root.position.set(pose.x, 0, pose.z)
      person.root.rotation.y = pose.yaw
      person.pose(
        {
          ...STAND,
          // The lean is what tells a jogger from a fast walker, and the rig has always had a
          // bone for it; the figure was simply never told to use it.
          lean: gait.lean,
          twist: gait.twist,
          head: Math.sin(t * 0.9 + path.seed) * 0.025 + (eased > 0.58 ? 0.025 : 0),
          headYaw: gait.headYaw ?? Math.sin(t * 0.55 + path.seed * 2) * 0.09,
          armTiltL: gait.armTiltL,
          armTiltR: gait.armTiltR,
          armL: gait.armL,
          armR: gait.armR,
          elbowL: gait.elbowL,
          elbowR: gait.elbowR,
          legL: gait.thighL,
          legR: gait.thighR,
          kneeL: gait.kneeL,
          kneeR: gait.kneeR,
        },
        gait.bob,
      )
    }
  })

  return <primitive object={group} name="near-people" />
}
