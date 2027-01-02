/**
 * The radar: a round map that turns with the camera, so "up" is always the way you are
 * looking. Redrawn every frame from the pre-rendered map picture (see mapImage.ts).
 */
import { useEffect, useRef } from 'react'
import { LANDMARKS } from '../config/landmarks'
import { WORLD_ORIGIN } from '../config/zones'
import { createProjection } from '../core/geo'
import { GPS_COLOUR, type NavRoute } from '../gameplay/navigation'
import { runtime } from '../state/runtime'
import type { MapImage } from './mapImage'

/** Metres from the centre of the radar to its rim. */
const RANGE = 150

/**
 * A route line in map metres, dashed.
 *
 * `width` and `dash` are in screen pixels, not metres: the caller has already scaled the context,
 * so a line that stayed 2.5 map units wide would be a ribbon at 1:1 and a hairline zoomed out.
 */
function drawRoute(
  ctx: CanvasRenderingContext2D,
  points: readonly { x: number; z: number }[],
  colour: string,
  width: number,
  zoom: number,
  dash: readonly number[],
): void {
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].z)
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].z)
  ctx.strokeStyle = colour
  ctx.lineWidth = width / zoom
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.setLineDash(dash.map((value) => value / zoom))
  ctx.stroke()
  ctx.setLineDash([])
}

const projection = createProjection(WORLD_ORIGIN)
const PINS = LANDMARKS.filter((landmark) => !landmark.onTop).map((landmark) => {
  const [x, z] = projection.toWorld(landmark.lookAt.lat, landmark.lookAt.lon)
  return { x, z }
})

export function Minimap({
  map,
  size,
  target,
  route,
  pin,
  pinRoute,
}: {
  map: MapImage
  size: number
  target?: { x: number; z: number }
  route?: readonly { x: number; z: number }[]
  /** The player's own dropped pin, and the street route to it. Drawn under the tour's gold. */
  pin?: { x: number; z: number } | null
  pinRoute?: NavRoute | null
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const routeRef = useRef(route)
  routeRef.current = route
  const pinRef = useRef(pin)
  pinRef.current = pin
  const pinRouteRef = useRef(pinRoute)
  pinRouteRef.current = pinRoute

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = canvas.height = Math.round(size * dpr)
    const half = canvas.width / 2
    /** Screen pixels per metre. */
    const zoom = half / RANGE

    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const { x, z, yaw } = runtime.player
      const heading = runtime.camera.yaw

      ctx.save()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.beginPath()
      ctx.arc(half, half, half, 0, Math.PI * 2)
      ctx.clip()
      ctx.fillStyle = '#1d2128'
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      // Turn the map so the camera's forward direction points up, centred on the player.
      ctx.translate(half, half)
      ctx.rotate(heading)
      ctx.scale(zoom, zoom)
      ctx.translate(-x, -z)

      // Copy only the square of map around the player (the diagonal covers any rotation).
      const reach = RANGE * 1.45
      const sx = Math.max(0, (x - reach - map.originX) * map.scale)
      const sy = Math.max(0, (z - reach - map.originZ) * map.scale)
      const sw = Math.min(map.canvas.width - sx, reach * 2 * map.scale)
      const sh = Math.min(map.canvas.height - sy, reach * 2 * map.scale)
      if (sw > 0 && sh > 0) {
        ctx.drawImage(
          map.canvas,
          sx,
          sy,
          sw,
          sh,
          map.originX + sx / map.scale,
          map.originZ + sy / map.scale,
          sw / map.scale,
          sh / map.scale,
        )
      }

      // Landmarks in range.
      ctx.fillStyle = '#00843d'
      for (const pin of PINS) {
        if (Math.abs(pin.x - x) > reach || Math.abs(pin.z - z) > reach) continue
        ctx.beginPath()
        ctx.arc(pin.x, pin.z, 3.2 / zoom, 0, Math.PI * 2)
        ctx.fill()
      }
      // The player's own destination first, so the tour's gold reads over it where both run.
      const gpsPin = pinRef.current
      const gpsRoute = pinRouteRef.current?.points
      if (gpsPin && gpsRoute && gpsRoute.length > 1) {
        drawRoute(ctx, gpsRoute, GPS_COLOUR, 2.2, zoom, [6, 4])
        const pulse = 1 + 0.14 * Math.sin(performance.now() / 260)
        ctx.beginPath()
        ctx.arc(gpsPin.x, gpsPin.z, (5.4 * pulse) / zoom, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(57, 211, 255, 0.24)'
        ctx.fill()
        // A diamond, not a second dot: the tour's target is a circle and these two can be on
        // screen together, and no player should have to guess which one they asked for.
        const d = 4.6 / zoom
        ctx.beginPath()
        ctx.moveTo(gpsPin.x, gpsPin.z - d)
        ctx.lineTo(gpsPin.x + d, gpsPin.z)
        ctx.lineTo(gpsPin.x, gpsPin.z + d)
        ctx.lineTo(gpsPin.x - d, gpsPin.z)
        ctx.closePath()
        ctx.fillStyle = GPS_COLOUR
        ctx.strokeStyle = '#08131a'
        ctx.lineWidth = 1.6 / zoom
        ctx.fill()
        ctx.stroke()
      }
      const routePoints = routeRef.current
      if (routePoints && routePoints.length > 1) {
        drawRoute(ctx, routePoints, 'rgba(255, 201, 60, 0.92)', 2.5, zoom, [7, 5])
      }
      if (target && Math.abs(target.x - x) <= reach && Math.abs(target.z - z) <= reach) {
        const pulse = 1 + 0.18 * Math.sin(performance.now() / 220)
        ctx.beginPath()
        ctx.arc(target.x, target.z, (8 * pulse) / zoom, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255, 201, 60, 0.22)'
        ctx.fill()
        ctx.beginPath()
        ctx.arc(target.x, target.z, 4.8 / zoom, 0, Math.PI * 2)
        ctx.fillStyle = '#ffc93c'
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 1.8 / zoom
        ctx.fill()
        ctx.stroke()
      }
      ctx.restore()

      // The player: an arrow at the centre, pointing the way the character faces.
      ctx.save()
      ctx.translate(half, half)
      ctx.rotate(heading - yaw)
      const a = half * 0.085
      ctx.beginPath()
      ctx.moveTo(0, -a * 1.5)
      ctx.lineTo(a, a)
      ctx.lineTo(0, a * 0.45)
      ctx.lineTo(-a, a)
      ctx.closePath()
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)'
      ctx.lineWidth = half * 0.02
      ctx.stroke()
      ctx.fill()
      ctx.restore()

      // North, riding the rim.
      const nx = half + Math.sin(heading) * (half - 11 * dpr)
      const ny = half - Math.cos(heading) * (half - 11 * dpr)
      ctx.beginPath()
      ctx.arc(nx, ny, 8 * dpr, 0, Math.PI * 2)
      ctx.fillStyle = '#c8102e'
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = `700 ${10 * dpr}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('N', nx, ny + 0.5 * dpr)
    }
    draw()
    return () => cancelAnimationFrame(frame)
    // `pin`, `pinRoute` and `route` are read through refs inside the loop, so a new route line does
    // not tear down the animation frame; only the canvas itself (a palette change) needs that.
  }, [map, size, target])

  return (
    <canvas
      ref={canvasRef}
      className="minimap"
      style={{ width: size, height: size }}
      aria-label="Minimap"
    />
  )
}
