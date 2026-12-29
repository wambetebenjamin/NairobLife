import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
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

/** Optional cinematic loop. P or the HUD toggles it; normal game camera resumes when off. */
export function NairobiDroneTour() {
  const [active, setActive] = useState(false)
  const progress = useRef(0)
  const look = useRef(new Vector3(14, 35, -12))
  const cameraPath = useMemo(() => new CatmullRomCurve3(CAMERA_POINTS, true, 'catmullrom', 0.5), [])
  const targetPath = useMemo(() => new CatmullRomCurve3(TARGET_POINTS, true, 'catmullrom', 0.5), [])

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.code !== 'KeyP' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (useGame.getState().phase !== 'playing' || runtime.flight || runtime.driving >= 0 || runtime.ride) return
      event.preventDefault()
      event.stopImmediatePropagation()
      setActive((value) => !value)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])

  useFrame(({ camera, clock }, delta) => {
    if (!active || useGame.getState().phase !== 'playing' || runtime.flight || runtime.driving >= 0 || runtime.ride) return
    const dt = Math.min(delta, 0.1)
    progress.current = (progress.current + dt / 48) % 1
    const position = cameraPath.getPointAt(progress.current)
    position.y += Math.sin(clock.elapsedTime * 1.4) * 0.25
    position.x += Math.cos(clock.elapsedTime * 0.9) * 0.18
    camera.position.lerp(position, 1 - Math.exp(-dt * 3.5))
    look.current.lerp(targetPath.getPointAt(progress.current), 1 - Math.exp(-dt * 4))
    camera.lookAt(look.current)
  })

  return <Html fullscreen zIndexRange={[20, 0]}>
    <div style={{ position: 'fixed', top: 18, left: 18, pointerEvents: 'auto' }}>
      <button type="button" onClick={() => setActive((value) => !value)} aria-pressed={active} style={{ padding: '9px 13px', border: '1px solid rgba(255,255,255,.25)', borderRadius: 8, background: active ? '#b91c1c' : 'rgba(15,23,42,.9)', color: '#fff', font: '700 12px system-ui', cursor: 'pointer' }}>
        {active ? '● Drone tour · P to stop' : '▶ Nairobi drone tour · P'}
      </button>
    </div>
  </Html>
}
