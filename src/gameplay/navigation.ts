/**
 * Dropped pins: the player's own destination, set by clicking the city map.
 *
 * The game already knows where its landmarks are, and the teleport menu can send the player to
 * any of them. What it could not do is say "there — that corner, that tree, that shop I walked
 * past". This module holds that pin, and the maths to put one on the map and take it off again.
 *
 * Like `fareMissions.ts`, none of this knows what a canvas is. The route line itself is worked out
 * by `ui/Hud.tsx`, which has the baked map and the street graph to hand, and handed back here
 * through `setRoute` so the minimap, the big map and the HUD all read one answer.
 */
import { create } from 'zustand'
import { WORLD_ORIGIN } from '../config/zones'
import { compassPoint, createProjection } from '../core/geo'

const projection = createProjection(WORLD_ORIGIN)

/** What a pin is called when the map has no name for that patch of ground. */
export const PIN_NAME = 'Dropped pin'

/** The colour of the player's own route line, distinct from the tour's gold. */
export const GPS_COLOUR = '#39d3ff'

/** How far outside the mapped area a click may still be honored, in metres. */
export const PIN_SLACK_M = 4

/** The piece of the world a map picture shows, in metres. `ui/mapImage.ts` produces this shape. */
export interface MapFrame {
  originX: number
  originZ: number
  width: number
  height: number
}

export interface Point {
  x: number
  z: number
}

export interface GpsPin extends Point {
  name: string
}

/** A street-following line to the pin, plus what it is worth to the player right now. */
export interface NavRoute {
  points: readonly Point[]
  /** Metres along the route, or straight-line if the streets do not reach. */
  distance: number
  /** Degrees clockwise from north, from the player to the next turn. */
  bearing: number
  /** False when no mapped street connects the two, so the line is a crow's flight. */
  onStreets: boolean
}

/** The lat/lon of a pin, for the HUD line that proves the pin is a real place. */
export function pinLatLon(pin: Point) {
  return projection.toLatLon(pin.x, pin.z)
}

/**
 * Where a click on the map picture lands in the world.
 *
 * `fx` and `fz` are fractions across the picture, which is what a click gives you once the
 * element's own box is divided out. Nothing here assumes the picture is square.
 */
export function mapPointToWorld(frame: MapFrame, fx: number, fz: number): Point {
  return {
    x: frame.originX + clampFraction(fx) * frame.width,
    z: frame.originZ + clampFraction(fz) * frame.height,
  }
}

/** The other direction: where a world point is drawn on the map picture, as fractions. */
export function worldToMapPoint(frame: MapFrame, x: number, z: number) {
  return {
    fx: frame.width > 0 ? (x - frame.originX) / frame.width : 0,
    fz: frame.height > 0 ? (z - frame.originZ) / frame.height : 0,
  }
}

function clampFraction(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/** Is this point inside the mapped city, allowing for a click on the very edge of the picture? */
export function insideMappedArea(frame: MapFrame, point: Point): boolean {
  const x = point.x - frame.originX
  const z = point.z - frame.originZ
  return (
    x >= -PIN_SLACK_M &&
    z >= -PIN_SLACK_M &&
    x <= frame.width + PIN_SLACK_M &&
    z <= frame.height + PIN_SLACK_M
  )
}

/** Straight-line distance and the compass bearing to aim by. */
export function headingFor(from: Point, to: Point): { distance: number; bearing: number } {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const degrees = (Math.atan2(dx, -dz) * 180) / Math.PI
  return { distance: Math.hypot(dx, dz), bearing: (degrees + 360) % 360 }
}

/** `240 m · WSW`: the one line the HUD and the map chip both print. */
export function routeLabel(route: { distance: number; bearing: number } | null): string {
  if (!route) return ''
  const metres = Math.round(route.distance)
  const rounded = metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${metres} m`
  return `${rounded} · ${compassPoint(route.bearing)} ${Math.round(route.bearing)}°`
}

export interface NavState {
  pin: GpsPin | null
  route: NavRoute | null
  /** Drop a pin. The route is cleared with it, because the old line leads somewhere else now. */
  drop: (pin: GpsPin) => void
  setRoute: (route: NavRoute | null) => void
  clear: () => void
}

export const useNav = create<NavState>()((set) => ({
  pin: null,
  route: null,
  drop: (pin) => set({ pin, route: null }),
  setRoute: (route) => set({ route }),
  clear: () => set({ pin: null, route: null }),
}))
