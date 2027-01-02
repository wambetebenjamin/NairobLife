/**
 * The prompts the game shows, held against the bindings that actually exist.
 *
 * `config/controls.ts` opens by promising that "the input system reads it to react to keys, and
 * the HUD reads it to print the controls help, so the two can never disagree". Both halves had
 * drifted: the HUD printed hard-coded `F` and `E`, the card those tables were written for was
 * never rendered, and a player standing at the KICC doors with a controller in hand had no button
 * for it. These tests are the disagreement detector in both directions — a prompt no binding
 * supports fails, and a binding no prompt explains fails.
 */
import { describe, expect, it } from 'vitest'
import { CONTROLS_HELP, DRIVING_HELP, HELD_KEYS, TAP_KEYS } from '../config/controls'
import { STRING_KEYS, translate, type StringKey } from '../config/strings'
import { PAD_BUTTONS, PAD_MENU, PAD_TAPS } from '../input/gamepad'
import {
  allActions,
  boundKeyLabels,
  cardText,
  drivingHint,
  helpRows,
  keyLabel,
  keysFor,
  knowsKey,
  OFF_TABLE_KEYS,
  PAD_GLYPHS,
  PAD_OMITTED,
  padButtonsFor,
  pickDevice,
  promptFor,
  promptText,
  type ControlAction,
} from './prompts'

const TABLE_CODES = [...Object.keys(HELD_KEYS), ...Object.keys(TAP_KEYS)]
const OFF_CODES = Object.keys(OFF_TABLE_KEYS)

describe('a prompt and a binding are the same fact', () => {
  it('names a key only for a key the game listens for', () => {
    for (const action of allActions()) {
      const prompt = promptFor(action, 'keyboard')
      if (!prompt) continue
      const table = TABLE_CODES.filter((code) => keyLabel(code) === prompt.glyph)
      const off = OFF_CODES.filter((code) => keyLabel(code) === prompt.glyph)
      expect(table.length + off.length, `nothing is labelled ${prompt.glyph}`).toBeGreaterThan(0)
      if (!table.length) continue // An off-table key: `Esc`, and nothing else here.
      const fires = table.some((code) => HELD_KEYS[code] === action || TAP_KEYS[code] === action)
      expect(fires, `${prompt.glyph} does not fire ${action}`).toBe(true)
    }
  })

  it('finds a key for every action the tables bind', () => {
    const actions = [...Object.values(TAP_KEYS), ...Object.values(HELD_KEYS)]
    for (const action of new Set(actions)) {
      expect(keysFor(action).length, `no key prints for ${action}`).toBeGreaterThan(0)
    }
  })

  it('knows the name of every code it is given', () => {
    // A special key with no name here prints its own code: `Tab` by luck, `Numpad5` as noise, and a
    // cap that reads like a stack trace. Bindings are added often; this fails the first time one is
    // added without a label.
    const unknown = TABLE_CODES.filter((code) => !knowsKey(code))
    expect(unknown, unknown.join(', ')).toEqual([])
    expect(knowsKey('Space'), 'Space is a word, not an unrecognized code').toBe(true)
    expect(knowsKey('Numpad5')).toBe(false)
  })

  it('prints WASD rather than the arrows, and the letter the game reacts to', () => {
    // Both are bound to walking; the card has room for one, and letters are what people look for.
    expect(promptFor('forward', 'keyboard')).toEqual({ kind: 'key', glyph: 'W' })
    expect(promptFor('right', 'keyboard')).toEqual({ kind: 'key', glyph: 'D' })
    expect(promptFor('enterVehicle', 'keyboard')).toEqual({ kind: 'key', glyph: 'F' })
    expect(promptFor('interact', 'keyboard')).toEqual({ kind: 'key', glyph: 'E' })
    // Physical keys, so the cap says `W` on an AZERTY board where that key is printed `Z`, which is
    // still the key the game reacts to.
    expect(keyLabel('KeyW')).toBe('W')
  })
})

describe('the controller can reach what the game offers', () => {
  /** Everything a player standing in the street can be *asked* to do, from the HUD's own prompts. */
  const NEEDS_A_BUTTON: ControlAction[] = [
    'enterVehicle',
    'interact',
    'nganyaRide',
    'jump',
    'sprint',
    'crouch',
    'teleport',
    'camera',
    'pause',
  ]

  it('has a button for every one of them', () => {
    for (const action of NEEDS_A_BUTTON) {
      const prompt = promptFor(action, 'pad')
      expect(prompt, `a controller cannot ${action}`).not.toBeNull()
      expect(prompt!.kind).toBe('pad')
      expect(prompt!.glyph.length, `${action} would print an empty cap`).toBeGreaterThan(0)
    }
  })

  it('says which button, and means it', () => {
    // These are the words a player reads. Changing a binding means changing this line on purpose.
    expect(promptText('enterVehicle', 'pad')).toBe('Y')
    expect(promptText('interact', 'pad')).toBe('LB')
    expect(promptText('nganyaRide', 'pad')).toBe('RB')
    expect(promptText('jump', 'pad')).toBe('A')
    expect(promptText('pause', 'pad')).toBe('Start')
    expect(promptText('forward', 'pad')).toBe('Left stick')
  })

  it('binds no button twice, and none a browser does not report', () => {
    const indices = [
      ...Object.keys(PAD_BUTTONS),
      ...Object.keys(PAD_TAPS),
      ...Object.keys(PAD_MENU),
    ].map(Number)
    expect(new Set(indices).size, `a button is bound twice: ${indices.join(',')}`).toBe(
      indices.length,
    )
    for (const index of indices) {
      expect(index, `button ${index} is not in the standard layout`).toBeLessThan(PAD_GLYPHS.length)
      expect(PAD_GLYPHS[index], `button ${index} has no name`).toBeTruthy()
    }
  })

  it('explains every key a controller cannot press, and stops explaining ones it can', () => {
    // Both directions, so the list cannot rot: an unexplained gap fails, and so does an explanation
    // left behind after someone bound the button.
    const gaps: string[] = []
    for (const action of allActions()) {
      const bound = padButtonsFor(action).length > 0
      if (bound) continue
      if (PAD_AXES_ONLY.has(action)) continue // Walking is a stick, not a button.
      gaps.push(action)
      expect(PAD_OMITTED[action], `${action}: no button, and no reason given`).toBeTruthy()
    }
    const stale = Object.keys(PAD_OMITTED).filter(
      (action) => padButtonsFor(action as ControlAction).length > 0,
    )
    expect(stale, `PAD_OMITTED still explains ${stale.join(', ')}, which is now bound`).toEqual([])
    expect(gaps.length).toBeGreaterThan(0)
  })

  it('names every key the controls card lists', () => {
    // The card is built from the action tables, and this is the line that stops it advertising a key
    // the game does not listen for — which is exactly what `P` had become before it was bound.
    // Anything on a card is either a key the tables bind, a controller button, or one of these words
    // about a gesture. The distinction is the point: a glyph is a promise, prose is a description.
    const prose = new Set(['Mouse', 'Right stick', 'Drag the right side'])
    const known = new Set([...boundKeyLabels(), ...PAD_GLYPHS, 'Left stick', '—'])
    for (const device of ['keyboard', 'pad', 'touch'] as const) {
      for (const driving of [false, true]) {
        for (const row of helpRows(device, driving)) {
          expect(row.label.length, 'a row with nothing to say').toBeGreaterThan(0)
          for (const prompt of row.prompts) {
            if (prompt.kind === 'prose') {
              expect(prose.has(prompt.glyph), `"${row.label}" says "${prompt.glyph}"`).toBe(true)
              continue
            }
            if (prompt.kind === 'button') {
              // An on-screen button is named by a translation key, so the check is that the key is
              // real and says something — the word itself belongs to the strings file.
              expect(prompt.labelKey, `"${row.label}" names no button`).toBeTruthy()
              expect(STRING_KEYS).toContain(prompt.labelKey)
              expect(translate('en', prompt.labelKey!).length).toBeGreaterThan(0)
              continue
            }
            expect(
              known.has(prompt.glyph),
              `${device} card prints "${prompt.glyph}" for "${row.label}"`,
            ).toBe(true)
          }
        }
      }
    }
  })

  it('shows the same card, differently, for each device', () => {
    // One row, three answers. A keyboard player needs `F`; a controller player needs the button that
    // is really bound; a phone player is pointed at the thing already on the glass.
    const word = (key: StringKey) => translate('en', key)
    const lift = (device: 'keyboard' | 'pad' | 'touch'): string =>
      cardText(
        helpRows(device).find((row) => row.label === 'Ride the KICC lift')!,
        word,
      )
    expect(lift('keyboard')).toBe('E')
    expect(lift('pad')).toBe('LB')
    expect(lift('touch')).toBe('KICC lift')

    const moving = (device: 'keyboard' | 'pad' | 'touch'): string =>
      cardText(
        helpRows(device).find((row) => row.label === 'Move')!,
        word,
      )
    expect(moving('keyboard')).toBe('W A S D')
    expect(moving('pad')).toBe('Left stick')
    expect(moving('touch')).toBe('Stick')
  })

  it('is honest about the moves a controller cannot make', () => {
    // Punch and kick are read from the animation state and have no button. The card prints a dash
    // rather than a lie, which is also the note that tells the next person what is missing.
    const punch = helpRows('pad').find((row) => row.label === 'Punch')!
    expect(punch.unavailable).toBe(true)
    expect(cardText(punch)).toBe('—')
    expect(cardText(helpRows('keyboard').find((row) => row.label === 'Punch')!)).toBe('J')
  })

  it('speaks the driving hint in the keys of the device in hand', () => {
    // This sentence used to be a string with `W S A D Space F` written into it. The words are
    // translated; the keys are not ours to translate, so they come from the tables.
    const word = (key: StringKey) => translate('en', key)
    expect(drivingHint('keyboard', word)).toBe(
      `W S ${word('drive')} · A D ${word('steer')} · Space ${word('handbrake')} · F ${word('getOut')}`,
    )
    const pad = drivingHint('pad', word)
    expect(pad).toContain('Left stick')
    expect(pad).toContain(`Y ${word('getOut')}`)
    expect(pad).not.toContain('Space')
    expect(drivingHint('touch', word)).toBe(word('drivingHelpTouch'))
  })

  it('names nothing in a hint that is not bound or translated', () => {
    // Each segment is "glyphs word", where the glyphs come from the tables and the word from the
    // strings file. Splitting it back apart is how this catches a hint that printed a key nobody
    // bound — the failure mode that made the drone tour's `P` a lie for a whole release.
    const word = (key: StringKey) => translate('en', key)
    const words = [word('drive'), word('steer'), word('handbrake'), word('getOut')]
    const glyphs = new Set([...boundKeyLabels(), ...PAD_GLYPHS, 'Left stick'])
    for (const device of ['keyboard', 'pad'] as const) {
      const segments = drivingHint(device, word).split(' · ')
      expect(segments.length).toBeGreaterThan(2)
      for (const segment of segments) {
        const tail = words.find((entry) => segment.endsWith(entry))
        expect(tail, `${device} hint says "${segment}", which ends in no known word`).toBeTruthy()
        let head = segment.slice(0, segment.length - tail!.length).trim()
        const names = [...glyphs].sort((a, b) => b.length - a.length)
        const found: string[] = []
        while (head) {
          // 'Left stick' is one control whose name is two words, so peel the longest match off the
          // front rather than splitting on spaces.
          const match = names.find((glyph) => head === glyph || head.startsWith(`${glyph} `))
          if (!match) break
          found.push(match)
          head = head.slice(match.length).trim()
        }
        expect(found.length, `${device} hint says "${segment}" with no key in it`).toBeGreaterThan(
          0,
        )
        expect(head, `${device} hint says "${segment}", which has a word nobody bound`).toBe('')
      }
    }
  })

  it('lists every row the tables define, for every device', () => {
    expect(helpRows('keyboard').length).toBe(CONTROLS_HELP.length)
    expect(helpRows('keyboard', true).length).toBe(DRIVING_HELP.length)
    expect(CONTROLS_HELP.length).toBeGreaterThan(10)
    // Nothing on the card may be blank for a keyboard: a row nobody can press is a row nobody wrote.
    for (const row of helpRows('keyboard')) {
      expect(row.unavailable, `"${row.label}" cannot be done on a keyboard`).toBe(false)
    }
  })

  it('writes down the handful of keys held outside the table', () => {
    // Not debt to repay today: pause cannot go through the table (the browser keeps Escape during
    // pointer lock), melee is read against the animation state, and R means something only inside a
    // cockpit. Listed so the card can print them, and so `scripts/input-table.test.ts` can prove
    // the list is complete and can only shrink.
    expect(Object.keys(OFF_TABLE_KEYS).sort()).toEqual(['Escape', 'KeyJ', 'KeyK', 'KeyR'])
    expect(boundKeyLabels()).toContain('R')
    expect(promptFor('pause', 'keyboard')).toEqual({ kind: 'key', glyph: 'Esc' })
  })
})

/** Movements a pad answers with a stick, which `PAD_OMITTED` is not obliged to explain. */
const PAD_AXES_ONLY = new Set<ControlAction>(['forward', 'back', 'left', 'right'])

describe('a phone has no keys to name', () => {
  it('points at the on-screen button instead', () => {
    const drive = promptFor('enterVehicle', 'touch')
    expect(drive).not.toBeNull()
    expect(drive!.kind).toBe('button')
    expect(translate('en', drive!.labelKey!)).toBe('Drive')
    // Sheng is a draft with gaps; every label a prompt can name has to survive the fallback.
    expect(translate('sheng', drive!.labelKey!).length).toBeGreaterThan(0)
    expect(promptFor('interact', 'touch')!.labelKey).toBe('kiccLift')
    expect(promptFor('forward', 'touch')!.kind).toBe('button')
  })

  it('admits what the glass cannot do', () => {
    // TouchControls draws a stick and five buttons. Anything else has no phone affordance, and a
    // card that implied otherwise would send a player hunting for a button that is not there.
    expect(promptFor('quality', 'touch')).toBeNull()
    expect(promptFor('fullscreen', 'touch')).toBeNull()
    expect(promptFor('pause', 'touch')).toBeNull()
  })

  it('speaks for the device in hand, controller first', () => {
    expect(pickDevice({ touch: false, pad: false })).toBe('keyboard')
    expect(pickDevice({ touch: true, pad: false })).toBe('touch')
    // A pad plugged into a phone still gets the thumb controls, but the next prompt has to name the
    // button the player is about to press.
    expect(pickDevice({ touch: true, pad: true })).toBe('pad')
  })
})

describe('the words the game says', () => {
  it('never tell the player to press a key that is not bound', () => {
    // Found by reading the UI copy: a toast told players to "press G" while G boards a Nganya and O
    // changes the graphics. The string was two characters from being a dead end.
    const labels = new Set(boundKeyLabels())
    const offenders: string[] = []
    for (const key of STRING_KEYS) {
      for (const text of [translate('en', key)]) {
        for (const match of text.matchAll(/\bPress\s+([A-Za-z][A-Za-z0-9]*)/g)) {
          if (!labels.has(match[1]!)) offenders.push(`${key}: "${match[0]}"`)
        }
      }
    }
    expect(offenders, offenders.join('\n')).toEqual([])
  })
})
