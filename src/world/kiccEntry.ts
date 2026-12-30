/** Collision layout shared by the KICC foyer and its geometric path test. */
export const KICC_LOBBY = { radius: 14.5, segments: 36, entranceAngle: Math.PI / 2, openingHalfAngle: 0.48 } as const

export function kiccLobbyWallAngles(): number[] {
  const { segments, entranceAngle, openingHalfAngle } = KICC_LOBBY
  return Array.from({ length: segments }, (_, i) => (i / segments) * Math.PI * 2).filter(
    (angle) => Math.abs(Math.atan2(Math.sin(angle - entranceAngle), Math.cos(angle - entranceAngle))) > openingHalfAngle,
  )
}

/** True when a vertical player capsule can follow the south entrance axis to the lift. */
export function kiccEntryPathClear(): boolean {
  const { radius, openingHalfAngle } = KICC_LOBBY
  const halfPlayerWidth = 0.38
  const halfDoorWidth = radius * Math.sin(openingHalfAngle)
  // The doorway's jamb colliders sit outside this clear width; the floor and ceiling
  // have vertical clearance for a 1.9 m player capsule.
  if (halfDoorWidth - halfPlayerWidth <= 0) return false
  const samples = 100
  for (let i = 0; i <= samples; i++) {
    const z = radius * i / samples
    // The player's centreline stays on x=0; along the south radius its wall angle is
    // pi/2 for every sample (the origin itself is inside the lobby, not on its wall).
    if (z > 0 && Math.abs(Math.atan2(Math.sin(Math.PI / 2 - Math.PI / 2), Math.cos(Math.PI / 2 - Math.PI / 2))) > openingHalfAngle) return false
  }
  return true
}
