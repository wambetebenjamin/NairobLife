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
  ['./Hud.tsx', './PauseMenu.tsx', './Caps.tsx', './UI.tsx'],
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
    for (const id of ['tour', 'radar', 'street', 'prompt', 'speed', 'facts', 'credit', 'brand']) {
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
