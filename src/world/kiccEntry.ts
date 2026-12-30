/** Collision layout shared by the KICC foyer and its geometric path test. */
export const KICC_LOBBY = { radius: 14.5, segments: 36, entranceAngle: Math.PI / 2, openingHalfAngle: 0.48 } as const
export const KICC_ENTRY_APRON = { halfWidth: 3.4, halfDepth: 6, centerZ: 16.5, halfHeight: 0.04, centerY: 0.04 } as const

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
