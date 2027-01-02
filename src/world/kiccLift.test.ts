/**
 * Getting a ride up KICC.
 *
 * The playtest asked for a lift the player can find from the street, press a key at, and ride to
 * the top. Three things have to be true for that, and none of them are visible in a screenshot:
 * the key has to come through the input table (so a paused game or an open map cannot ride it),
 * the landing a player asks for has to be one the building actually has a door onto, and the
 * street call point has to be the doorway in the lobby wall rather than the shaft behind it.
 */
import { describe, expect, it } from 'vitest'
import { TAP_KEYS } from '../config/controls'
import { cardText, helpRows } from '../input/prompts'
import {
  KICC_DOORWAY,
  KICC_LOBBY,
  KICC_LIFT_STANDING,
  KICC_TOWER,
  LIFT_ROOF,
  LIFT_STREET,
  liftCanBoard,
  liftDestination,
} from './kiccEntry'

const SOURCES = import.meta.glob<string>(['./KiccLiftWithPassenger.tsx', './World.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
const textOf = (name: string): string => {
  const found = Object.entries(SOURCES).find(([path]) => path.endsWith(name))
  expect(found, `${name} is not in the build`).toBeTruthy()
  return found![1]
}

describe('the lift key comes from the input table', () => {
  it('binds E to using whatever is in front of the player', () => {
    expect(TAP_KEYS.KeyE).toBe('interact')
    expect(TAP_KEYS.PageUp).toBe('liftUp')
    expect(TAP_KEYS.PageDown).toBe('liftDown')
  })

  it('prints those keys on the controls card, because the HUD reads the same table', () => {
    const card = helpRows('keyboard').map((row) => cardText(row))
    expect(card).toContain('E')
    expect(card).toContain('PgUp PgDn')
    // And a controller player is told the truth about what they can press.
    const pad = helpRows('pad').map((row) => cardText(row))
    expect(pad).toContain('LB')
    expect(pad).toContain('—')
  })

  it('does not listen for the key itself', () => {
    // The component used to add its own window keydown listener, which fired while the game was
    // paused, while the map was open, and to anybody who could reach a keyboard at all.
    expect(textOf('KiccLiftWithPassenger.tsx')).not.toMatch(/addEventListener\(\s*['"]keydown/)
  })

  it('is mounted, and mounted in the zone whose tower it rides', () => {
    const world = textOf('World.tsx')
    expect(world).toMatch(/<KiccLiftWithPassenger\b/)
    expect(world).toMatch(/zone\.id === 'nairobi-cbd' && <KiccLiftWithPassenger/)
  })
})

describe('the floors a KICC lift can promise', () => {
  it('sends a request to the first landing that way', () => {
    expect(liftDestination(LIFT_STREET, 1)).toBe(LIFT_ROOF)
    expect(liftDestination(LIFT_ROOF, -1)).toBe(LIFT_STREET)
  })

  it('refuses to open a door onto thin air', () => {
    // Above the roof deck there is a helipad and a railing; below the street there is a basement
    // nobody mapped. Asking for either keeps the cab where it is.
    expect(liftDestination(LIFT_ROOF, 1)).toBe(LIFT_ROOF)
    expect(liftDestination(LIFT_STREET, -1)).toBe(LIFT_STREET)
    expect(liftDestination(LIFT_STREET, 0)).toBe(LIFT_STREET)
  })

  it('only boards when there is somewhere to go', () => {
    expect(liftCanBoard(LIFT_STREET, LIFT_ROOF)).toBe(true)
    expect(liftCanBoard(LIFT_ROOF, LIFT_STREET)).toBe(true)
    expect(liftCanBoard(LIFT_STREET, LIFT_STREET)).toBe(false)
  })

  it('counts the roof as the top floor the HUD can print', () => {
    expect(LIFT_ROOF).toBeGreaterThan(LIFT_STREET)
    // Twenty-seven floors is what the tower has, and what the cab's panel ticks through.
    expect(LIFT_ROOF).toBe(27)
  })
})

describe('the street call point', () => {
  it('is the doorway in the lobby wall, not a remembered coordinate', () => {
    const fromCentre = Math.hypot(KICC_DOORWAY.x - KICC_TOWER.x, KICC_DOORWAY.z - KICC_TOWER.z)
    expect(fromCentre).toBeCloseTo(KICC_LOBBY.radius, 6)
    // …and on the spoke the wall leaves open, which is the side facing the pavement.
    const angle = Math.atan2(KICC_DOORWAY.z - KICC_TOWER.z, KICC_DOORWAY.x - KICC_TOWER.x)
    const off = Math.atan2(
      Math.sin(angle - KICC_LOBBY.entranceAngle),
      Math.cos(angle - KICC_LOBBY.entranceAngle),
    )
    expect(off).toBeCloseTo(0, 6)
  })

  it('is a separate place to stand from the cab', () => {
    // If the doorway landed on top of the shaft, "offered from the street" would be the same
    // test as "offered at the doors" and the walk-in would never be seen.
    const fromShaft = Math.hypot(
      KICC_LIFT_STANDING.x - KICC_TOWER.x,
      KICC_LIFT_STANDING.z - KICC_TOWER.z,
    )
    expect(fromShaft).toBeGreaterThan(6)
    // Outside the doors, on the approach, not inside the foyer.
    expect(KICC_LIFT_STANDING.z).toBeGreaterThan(KICC_DOORWAY.z)
  })
})
