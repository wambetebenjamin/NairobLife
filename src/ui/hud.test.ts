/**
 * The HUD file has to match the plan it is handed.
 *
 * `layout.ts` can be perfectly correct and still be decorative if `Hud.tsx` draws a panel without
 * asking, or hard-codes a key that a controller has never bound. Those are the failures a screenshot
 * cannot show either — a wrong letter on a prompt looks exactly like a right one — so they are checked
 * against the shipped bytes of the component instead.
 */
import { describe, expect, it } from 'vitest'
import { PANEL_PRIORITY } from './layout'

const SOURCES = import.meta.glob<string>(
  ['./Hud.tsx', './PauseMenu.tsx', './Caps.tsx', './UI.tsx', './TeleportMenu.tsx'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
)
const textOf = (name: string): string => {
  const found = Object.entries(SOURCES).find(([path]) => path.endsWith(name))
  if (!found) throw new Error(`${name} is not in the build`)
  return found[1]
}
const hud = textOf('Hud.tsx')

describe('the HUD asks the layout before it draws', () => {
  it('places every panel the layout ranks', () => {
    // A panel with a priority and no renderer would be measured, budgeted, and never seen; one with a
    // renderer and no priority would be drawn wherever CSS felt like putting it.
    for (const id of PANEL_PRIORITY) {
      expect(hud, `${id} is placed by the layout but drawn by nobody`).toContain(`'${id}'`)
    }
  })

  it('gates the panels that can be refused', () => {
    for (const id of [
      'tour',
      'radar',
      'street',
      'prompt',
      'speed',
      'facts',
      'credit',
      'brand',
      'fare',
    ]) {
      expect(hud, `${id} is drawn without asking whether it fits`).toContain(`shown('${id}')`)
    }
  })

  it('names the control the player holds, in the prompt and on the buttons', () => {
    expect(hud).toContain('promptFor(')
    expect(hud).toContain('sample.device')
    expect(hud).toContain('pickDevice({')
  })

  it('no longer spells out keys it used to remember', () => {
    // These were the two hard-coded caps. A controller has no F and no E, so a player with a pad was
    // told to press a letter on a keyboard they are not holding.
    expect(hud).not.toMatch(/<kbd>F<\/kbd>/)
    expect(hud).not.toMatch(/<kbd>E<\/kbd>/)
    expect(hud).not.toMatch(/hotkey=/)
  })

  it('does not track a pointer device on every event', () => {
    // The device is read with the rest of the frame sample, four times a second, instead.
    expect(hud).not.toMatch(/addEventListener\(\s*['"](pointerdown|keydown)/)
  })

  it('has a way to the controls card from both the toolbar and the pause menu', () => {
    expect(hud).toContain('ControlsCard')
    expect(textOf('PauseMenu.tsx')).toContain('ControlsCard')
    // The blur switch is on the overlay root, because the toasts and the thumb stick are not inside the
    // HUD and blur too.
    expect(textOf('UI.tsx')).toContain('ui--flat')
    expect(textOf('UI.tsx')).toContain('hudBlur(')
  })

  it('keeps the instruments off the React path', () => {
    // The whole HUD samples at 4 Hz. Only the rev strip is allowed an animation frame, and it writes a
    // custom property rather than calling setState — otherwise the overlay would reconcile 60 times a
    // second over a canvas that is already drawing at that rate. One loop: the seed call and the
    // reschedule inside it, and no `useFrame` (the HUD is DOM, outside the canvas).
    expect((hud.match(/requestAnimationFrame/g) ?? []).length).toBe(2)
    expect(hud).toContain('cancelAnimationFrame')
    expect(hud).not.toMatch(/\buseFrame\b/)
    const loop = hud.slice(hud.indexOf('const tick'), hud.indexOf('}, [sweep'))
    expect(loop).toBeTruthy()
    expect(loop).not.toContain('setSample')
    expect(loop).toContain("setProperty('--revs'")
  })
})

describe('one place to draw a control', () => {
  it('draws a control prompt in one place', () => {
    // Otherwise the toolbar, the offer and the card each invent their own key cap, and the first
    // binding change makes them disagree about what `F` was.
    expect(hud).toContain("from './Caps'")
    expect(textOf('Caps.tsx')).toContain('cap--pad')
    expect(hud).not.toContain('function Cap(')
  })

  it('has no key caps left in the toolbar markup', () => {
    // The cap is a component now; a raw <kbd> in the HUD would be a letter nobody bound.
    expect(hud).not.toMatch(/<kbd>[A-Z<]/)
  })
})

describe('the fare and pin readouts', () => {
  it('ask the layout before drawing the wallet line', () => {
    // The row is the panel the layout refuses first, so the component has to ask. A cluster that
    // printed the wallet anyway would be a panel drawn where the plan said there was no room.
    expect(hud).toContain("shown('fare')")
    expect(hud).toContain('showFare=')
    expect(hud).toContain('showFare &&')
  })

  it('take the money from the store that holds it, and the queue from the one that runs it', () => {
    // One place per fact: the wallet is gameStore's, the fare queue is gameplay's, and the numbers
    // between them are dashboard's. A component that did its own arithmetic could disagree with the
    // pause menu about what the player has earned.
    expect(hud).toContain("from '../gameplay/fareMissions'")
    expect(hud).toContain("from '../gameplay/navigation'")
    expect(hud).toContain('fareReadout')
    expect(hud).toContain('walletText')
  })

  it('hands the radar the pin as well as the tour', () => {
    expect(hud).toContain('pin={pin}')
    expect(hud).toContain('pinRoute={pinRoute}')
  })

  it('routes to a dropped pin with the same street graph the tour uses', () => {
    // Not a straight line: a sat-nav that draws through buildings teaches the player nothing about
    // the city, and the graph is already built once per landmark tour.
    expect(hud).toContain('createFootRoute(graph, pin)')
    expect(hud).toContain('buildRoadGraph(')
  })
})

describe('a dropped readout is still reachable', () => {
  const menu = textOf('PauseMenu.tsx')
  const map = textOf('TeleportMenu.tsx')

  it('keeps the fares toggle in the pause menu, where the wallet line cannot be needed', () => {
    // The wallet line is the panel the layout refuses first, so the switch that turns it into a job
    // has to live somewhere every screen size can reach. `planHud`'s own contract says as much:
    // what a dropped panel said is still in the pause menu, the settings and the map.
    expect(menu).toContain("from '../gameplay/fareMissions'")
    expect(menu).toContain('toggleFares')
    expect(menu).toContain("t('faresStop')")
    expect(menu).toContain("t('faresStart')")
  })

  it('names the destination on the map screen too', () => {
    // The pin lives in a store, not in a component's state, because three surfaces show it: the
    // map, the radar and the wallet line. One owner, three readers.
    expect(map).toContain("from '../gameplay/navigation'")
    expect(map).toContain('useNav')
    expect(map).toContain("t('gpsHint')")
  })
})

describe('a click on the city map is a destination', () => {
  const map = textOf('TeleportMenu.tsx')

  it('converts the click through the projection, not by eyeballing pixels', () => {
    expect(map).toContain('mapPointToWorld(')
    expect(map).toContain('insideMappedArea(')
  })

  it('leaves the landmark pins alone', () => {
    // Without this guard, tapping "Uhuru Park" on the map would teleport the player *and* drop a pin
    // on top of the landmark, and the radar would show two destinations for one place.
    expect(map).toContain("closest('button, .atlas__gps')")
  })

  it('does not move the player', () => {
    // A GPS destination is a promise about a line, not a fast travel: `teleportTo` is for landmarks.
    const clicks = map.slice(map.indexOf('const pinFromClick'), map.indexOf('const planned'))
    expect(clicks).not.toContain('teleportTo(')
    expect(clicks).toContain('dropPin(')
  })
})
