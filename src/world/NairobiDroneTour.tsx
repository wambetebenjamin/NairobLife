import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { CatmullRomCurve3, Vector3 } from 'three'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'

const CAMERA_POINTS = [
  [-95, 88, 125], [-25, 24, 96], [55, 22, 92], [48, 28, 46], [-32, 34, 24],
  [-12, 72, 18], [32, 114, 6], [34, 116, -28], [-4, 118, -32], [-65, 110, 45],
].map(([x, y, z]) => new Vector3(x, y, z))
const TARGET_POINTS = [
  [0, 12, 65], [10, 11, 82], [25, 10, 82], [0, 14, 15], [-18, 16, -6],
  [14, 68, -12], [14, 106, -13], [14, 106, -13], [14, 102, -10], [5, 45, 20],
].map(([x, y, z]) => new Vector3(x, y, z))

/**
 * Optional 48-second cinema loop. It is never active on game start; P hands control back.
 *
 * The key comes in through `config/controls.ts` → `game/actions.ts` like every other one, so the
 * toolbar cap, the controls card and the pause guards are all talking about the same press. This
 * component used to add its own `keydown` listener, which answered P even with the teleport map open
 * and was invisible to anything that reads the table — including the HUD.
 */
export function NairobiDroneTour() {
  const active = useGame((state) => state.droneTourActive)
  const progress = useRef(0)
  const look = useRef(new Vector3(14, 35, -12))
  const path = useMemo(() => new CatmullRomCurve3(CAMERA_POINTS, true, 'catmullrom', 0.5), [])
  const targets = useMemo(() => new CatmullRomCurve3(TARGET_POINTS, true, 'catmullrom', 0.5), [])

  useFrame(({ camera, clock }, delta) => {
    if (!active || useGame.getState().phase !== 'playing') return
    if (runtime.flight || runtime.driving >= 0 || runtime.ride) {
      useGame.getState().setDroneTourActive(false)
      return
    }
    const dt = Math.min(delta, 0.1)
    progress.current = (progress.current + dt / 48) % 1
    const position = path.getPointAt(progress.current)
    position.y += Math.sin(clock.elapsedTime * 1.4) * 0.22
    position.x += Math.cos(clock.elapsedTime * 0.9) * 0.16
    camera.position.lerp(position, 1 - Math.exp(-dt * 3.5))
    look.current.lerp(targets.getPointAt(progress.current), 1 - Math.exp(-dt * 4))
    camera.lookAt(look.current)
  })
  return null
}
