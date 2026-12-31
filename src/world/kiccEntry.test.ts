import { describe, expect, it } from 'vitest'
import { KICC_LOBBY, kiccEntryPathClear, kiccLobbyWallAngles } from './kiccEntry'

describe('KICC lobby entrance collision layout', () => {
  it('keeps the south-axis plaza-to-lobby-to-lift route inside the open doorway', () => {
    expect(kiccEntryPathClear()).toBe(true)
    const wallAngles = kiccLobbyWallAngles()
    const entrance = Math.PI / 2
    // No wall segment collider is allowed inside the doorway's angular opening.
    expect(wallAngles.every((angle) =>
      Math.abs(Math.atan2(Math.sin(angle - entrance), Math.cos(angle - entrance))) > KICC_LOBBY.openingHalfAngle,
    )).toBe(true)
  })
})
