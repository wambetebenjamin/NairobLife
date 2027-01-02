/**
 * Nothing outside the binding table may ask "which key was that?"
 *
 * `config/controls.ts` is the single list of bindings, and the HUD reads it back so a key cap on
 * screen is a key the game reacts to (`src/ui/prompts.ts`). That promise only holds while every
 * listener goes through it. It did not: the drone tour had its own `keydown` for `P`, which is how
 * a toolbar button ends up advertising a key that does nothing while the teleport map is open, and
 * how a binding becomes invisible to a controller, a phone, and the remap screen nobody has written
 * yet.
 *
 * This file reads the sources, not a mock, because the thing being tested is where a literal lives.
 * Three of the four exceptions are legitimate and are named with their reason in `OFF_TABLE_KEYS`.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HELD_KEYS, OFF_TABLE_KEYS, TAP_KEYS, type TapAction } from '../src/config/controls'

const CODE_TEST = /\.code\s*[!=]==\s*'([A-Za-z0-9]+)'/g
const KEY_TEST = /\.key\s*[!=]==\s*'([A-Za-z0-9]+)'/g

/** Every `src` file that can be read as text: the game's own code, not its assets. */
function sources(dir: URL): URL[] {
  const found: URL[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir)
    if (entry.isDirectory()) found.push(...sources(url))
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) found.push(url)
  }
  return found
}

const files = sources(new URL('../src/', import.meta.url))
const read = (url: URL): string => readFileSync(url, 'utf8')

const bound = new Set([...Object.values(HELD_KEYS), ...Object.values(TAP_KEYS)])
const boundCodes = new Set([...Object.keys(HELD_KEYS), ...Object.keys(TAP_KEYS)])
const offCodes = new Set(Object.keys(OFF_TABLE_KEYS))

describe('every key the game listens for is in one table', () => {
  it('compares no key code outside the table without writing down why', () => {
    const strays: string[] = []
    for (const url of files) {
      const path = decodeURIComponent(url.pathname).split('/src/')[1]
      const text = read(url)
      for (const match of text.matchAll(CODE_TEST)) {
        const code = match[1]!
        if (boundCodes.has(code) || offCodes.has(code)) continue
        strays.push(`${path}: '${code}'`)
      }
    }
    expect(strays, `unlisted listeners:\n${strays.join('\n')}`).toEqual([])
  })

  it('still needs every exception it claims', () => {
    // The other direction: a listener that was moved into the table must leave the debt list, or
    // the next person reads a comment about code that no longer exists.
    const live = new Set<string>()
    for (const url of files) {
      for (const match of read(url).matchAll(CODE_TEST)) live.add(match[1]!)
    }
    const stale = [...offCodes].filter((code) => !live.has(code))
    expect(stale, `nothing listens for ${stale.join(', ')} any more: drop them`).toEqual([])
    expect(live.size).toBeGreaterThan(0)
  })

  it('binds codes, not labels, so an AZERTY keyboard still works', () => {
    // `event.key` is the printed character: on a French keyboard the W key says 'z', and a control
    // bound that way does the wrong thing while the cap says the right one. Menus are the exception
    // — there the browser's own Esc and Tab behaviour is what is being caught, not a binding.
    const byLabel: string[] = []
    for (const url of files) {
      const path = decodeURIComponent(url.pathname).split('/src/')[1]
      if (path.startsWith('ui/')) continue
      for (const match of read(url).matchAll(KEY_TEST)) byLabel.push(`${path}: '${match[1]}'`)
    }
    expect(byLabel, `bound by printed label:\n${byLabel.join('\n')}`).toEqual([])
  })

  it('handles every action the table can produce', () => {
    // A binding with no handler is a dead key that still gets printed on a button. `P` was that bug
    // from the other side: printed on the toolbar, honoured by a listener this table could not see.
    const actions = read(new URL('../src/game/actions.ts', import.meta.url))
    for (const action of new Set(Object.values(TAP_KEYS))) {
      expect(actions, `nothing handles the tap '${action}'`).toContain(`case '${action}':`)
    }
  })

  it('covers the actions the game says it knows', () => {
    // The union type in controls.ts is the contract; every member must be bound or deliberately
    // reserved, so a type added while writing a feature cannot go quietly unheard.
    const declared: TapAction[] = [
      'teleport',
      'camera',
      'engineVoice',
      'streetAudio',
      'hud',
      'quality',
      'haze',
      'weather',
      'night',
      'timeBack',
      'timeForward',
      'fullscreen',
      'enterVehicle',
      'interact',
      'liftUp',
      'liftDown',
      'nganyaRide',
      'nganyaMusic',
      'droneTour',
      'reconPulse',
    ]
    const boundActions = new Set([...Object.values(TAP_KEYS), ...Object.values(HELD_KEYS)])
    for (const action of declared) {
      expect(boundActions.has(action), `'${action}' is declared but bound to nothing`).toBe(true)
    }
    // Pause is a MenuAction rather than a TapAction, because it has to work while paused.
    expect(OFF_TABLE_KEYS.Escape).toContain('pointer is locked')
  })

  it('has a controller answer for the things a player is asked to do', () => {
    // Repeated here from the other side of the fence, because the pad table lives in input/. The
    // KICC lift and a Nganya ride were both keyboard-and-mouse only: a pad player stood at the doors.
    const gamepad = read(new URL('../src/input/gamepad.ts', import.meta.url))
    for (const action of [
      'enterVehicle',
      'interact',
      'nganyaRide',
      'teleport',
      'camera',
      'pause',
    ]) {
      expect(gamepad, `'${action}' cannot be pressed on a controller`).toContain(`'${action}'`)
    }
    expect(bound.has('interact')).toBe(true)
  })
})
