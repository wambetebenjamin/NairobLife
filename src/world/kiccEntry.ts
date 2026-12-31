/** Collision layout shared by the KICC foyer and its geometric path test. */
export const KICC_LOBBY = { radius: 14.5, segments: 36, entranceAngle: Math.PI / 2, openingHalfAngle: 0.48 } as const
export const KICC_ENTRY_APRON = { halfWidth: 3.4, halfDepth: 6, centerZ: 16.5, halfHeight: 0.04, centerY: 0.04 } as const

/** Where the tower stands: its lobby, its lift shaft and its roof are one column. */
export const KICC_TOWER = { x: 1, z: 6 } as const

/**
 * The street-facing doorway, worked out from the wall rather than remembered by hand.
 *
 * The lobby ring has exactly one gap, at `entranceAngle`, and the courtyard puts its paved
 * approach and its portal on that spoke — so the place a player walks up to from the pavement
 * is the wall's own opening, at radius `radius` from the tower centre.
 */
export const KICC_DOORWAY = {
  x: KICC_TOWER.x + Math.cos(KICC_LOBBY.entranceAngle) * KICC_LOBBY.radius,
  z: KICC_TOWER.z + Math.sin(KICC_LOBBY.entranceAngle) * KICC_LOBBY.radius,
} as const

/** Where somebody waiting for the lift stands: on the entry mat, outside the open doors. */
export const KICC_LIFT_STANDING = { x: KICC_DOORWAY.x, z: KICC_DOORWAY.z + 1 } as const

/** The landings the shaft has a door onto. Everything between them is sealed concrete. */
export const LIFT_STREET = 0
export const LIFT_ROOF = 27

/**
 * Which landing a PageUp (+1) or PageDown (−1) asks the cab for.
 *
 * KICC's lift serves two floors, because two floors have doors: the street, and the roof deck
 * the helipad sits on. A request therefore means "the first landing that way", and asking above
 * the roof or below the street keeps the cab where it is rather than inventing a floor to open
 * onto thin air.
 */
export function liftDestination(cabFloor: number, asked: number): number {
  if (asked > 0) return cabFloor < LIFT_ROOF ? LIFT_ROOF : cabFloor
  if (asked < 0) return cabFloor > LIFT_STREET ? LIFT_STREET : cabFloor
  return cabFloor
}

/** Is there a ride to be had? A lift standing on the floor you asked for has nothing to do. */
export function liftCanBoard(cabFloor: number, destination: number): boolean {
  return destination !== cabFloor
}

export function kiccLobbyWallAngles(): number[] {
  const { segments, entranceAngle, openingHalfAngle } = KICC_LOBBY
  return Array.from({ length: segments }, (_, i) => (i / segments) * Math.PI * 2).filter(
    (angle) => Math.abs(Math.atan2(Math.sin(angle - entranceAngle), Math.cos(angle - entranceAngle))) > openingHalfAngle,
  )
}

/** True when a player-sized body has continuous floor and wall clearance into the foyer. */
export function kiccEntryPathClear(): boolean {
  const { radius, openingHalfAngle } = KICC_LOBBY
  const { halfWidth, halfDepth, centerZ, halfHeight } = KICC_ENTRY_APRON
  const playerHalfWidth = 0.38
  const openingHalfWidth = radius * Math.sin(openingHalfAngle)
  const apronMinZ = centerZ - halfDepth
  const apronMaxZ = centerZ + halfDepth
  const doorwayIntersectsApron = apronMinZ < radius && apronMaxZ > radius
  const apronOverlapsLobbyFloor = apronMinZ < radius
  const hasPlayerClearance = openingHalfWidth > playerHalfWidth && halfWidth > playerHalfWidth && halfHeight <= 0.25
  return doorwayIntersectsApron && apronOverlapsLobbyFloor && hasPlayerClearance &&
    kiccLobbyWallAngles().every((angle) =>
      Math.abs(Math.atan2(Math.sin(angle - KICC_LOBBY.entranceAngle), Math.cos(angle - KICC_LOBBY.entranceAngle))) > openingHalfAngle,
    )
}
