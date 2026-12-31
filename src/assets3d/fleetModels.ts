/** Which uploaded model dresses which kind of vehicle. `yaw` faces each one forwards. */
import type { VehicleKind } from '../config/vehicles'

const RIGHT = -Math.PI / 2

/**
 * A quarter-turn the other way, for a model drawn with its nose along −x: `toParts` asks `yaw`
 * to bring the front round to +z, which is what stands the uploaded bodas up. Which end is the
 * front is in the file itself — the widest, highest cluster of vertices, the bars and mirrors,
 * sits against the −x wheel, and the tail tapers away from it at +x.
 */
const NOSE_ON_MINUS_X = Math.PI / 2

export interface FleetModel {
  name: string
  kind: VehicleKind
  yaw?: number
  /** How often it turns up compared with the others of its kind. */
  weight: number
  /** Repaints the model's "paint" material, so one file gives several colours. */
  paint?: string
  /** Draws bigger than an ordinary car. The collision box stays car sized. */
  scale?: number
}

function colourways(name: string, weight: number, colours: string[]): FleetModel[] {
  return colours.map((paint) => ({ name, kind: 'car', paint, weight }))
}

export const FLEET_MODELS: readonly FleetModel[] = [
  { name: 'hilux', kind: 'car', weight: 3 },
  { name: 'hilux05', kind: 'car', yaw: Math.PI, weight: 3 },
  { name: 'lc_a', kind: 'car', weight: 3 },
  { name: 'lc_b', kind: 'car', weight: 2 },
  { name: 'taos', kind: 'car', weight: 3 },
  { name: 'blue', kind: 'car', yaw: RIGHT, weight: 3 },
  { name: 'grey', kind: 'car', yaw: RIGHT, weight: 3 },
  { name: 'black', kind: 'car', yaw: RIGHT, weight: 3 },
  { name: 'compact', kind: 'car', weight: 3 },
  { name: 'hatch', kind: 'car', yaw: RIGHT, weight: 2 },
  { name: 'gold', kind: 'car', yaw: RIGHT, weight: 1 },
  { name: 'purple', kind: 'car', yaw: -RIGHT, weight: 1 },
  { name: 'orange', kind: 'car', yaw: RIGHT, weight: 1 },
  { name: 'bugatti', kind: 'car', weight: 1 },
  // Licensed fictional hypercars imported from SummerEngine/template-3d-racing-game.
  { name: 'player_hypercar', kind: 'car', weight: 1 },
  { name: 'customizable_hypercar', kind: 'car', weight: 1 },
  ...colourways('prado', 2, ['#8d857a', '#eef0f2', '#16181b', '#7b1f24']),
  ...colourways('prado_classic', 1, ['#b8893f', '#4d5b45', '#3d5a78']),
  ...colourways('forester', 2, ['#e9ecef', '#c4c8cd', '#4f5d32']),
  ...colourways('outback', 1, ['#5b6242', '#f1f1ee', '#2b2f36']),
  ...colourways('wrx', 1, ['#1351c9', '#f4f4f2', '#b3121a']),
  { name: 'police_lc79', kind: 'car', weight: 3, scale: 1.12 },
  { name: 'police_lc76', kind: 'car', weight: 2, scale: 1.08 },
  { name: 'police_forester', kind: 'car', weight: 2 },
  { name: 'police_dci', kind: 'car', weight: 1 },
  { name: 'bike_a', kind: 'boda', yaw: NOSE_ON_MINUS_X, weight: 2 },
  { name: 'bike_b', kind: 'boda', yaw: NOSE_ON_MINUS_X, weight: 1 },
  { name: 'matatu_a', kind: 'matatu', weight: 1 },
  { name: 'matatu_b', kind: 'matatu', weight: 1 },
  { name: 'white', kind: 'matatu', yaw: RIGHT, weight: 1 },
  { name: 'nganya', kind: 'nganya', weight: 1 },
]
