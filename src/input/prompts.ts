/**
 * "Press this" — in whatever the player is actually holding.
 *
 * The tables in `config/controls.ts` (keyboard) and `input/gamepad.ts` (controller) are the
 * only bindings that exist; this file reads *backwards* through them, so a prompt can never
 * claim a key the game does not listen for. That is the same promise the key tables were
 * written to keep — "the input system reads it to react to keys, and the HUD reads it to print
 * the controls help" — which had quietly stopped being true: the HUD hard-coded `F` and `E`, and
 * a player on a controller was told to press a letter that is not on a controller.
 *
 * Three devices, because a phone has no keys at all. There the answer is not a glyph but a
 * `StringKey` naming the on-screen button, so the card can say "the Drive button" in the
 * language the player chose, and if the button ever changes name the card follows it.
 *
 * No React, no DOM: this is a lookup table, and `prompts.test.ts` holds it against the bindings.
 */
import {
  CONTROLS_HELP,
  DRIVING_HELP,
  HELD_KEYS,
  OFF_TABLE_KEYS,
  TAP_KEYS,
  type ControlsRow,
  type HeldAction,
  type MenuAction,
  type TapAction,
} from '../config/controls'
import type { StringKey } from '../config/strings'
import { PAD_BUTTONS, PAD_MENU, PAD_TAPS } from './gamepad'

export { OFF_TABLE_KEYS } from '../config/controls'

export type ControlAction = TapAction | HeldAction | MenuAction
export type PromptDevice = 'keyboard' | 'pad' | 'touch'

/**
 * How a prompt should be drawn.
 *
 * `prose` is not a control at all: it is the description of a gesture ("drag the right side"), which
 * is the one thing a card may print that no binding table can vouch for. Keeping it a separate kind
 * is what lets `prompts.test.ts` demand that everything else names something that is really bound.
 */
export type PromptKind = 'key' | 'pad' | 'button' | 'prose'

export interface Prompt {
  kind: PromptKind
  /** The short thing to print: `F`, `LB`, `↑`. Empty when `labelKey` carries the message. */
  glyph: string
  /** On touch there is no glyph; this is the word the on-screen button is wearing. */
  labelKey?: StringKey
}

/**
 * The names a browser reports for keys that are not letters or digits.
 *
 * `event.code` values on the left, because that is what the tables store: physical keys, so the
 * prompt says `W` on an AZERTY keyboard where that key is labelled `Z` — and the player presses
 * the same key the game reacts to either way.
 */
const CODE_LABELS: Record<string, string> = {
  Space: 'Space',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Alt',
  Enter: 'Enter',
  Escape: 'Esc',
  Tab: 'Tab',
  Backspace: '⌫',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Home: 'Home',
  End: 'End',
  Insert: 'Ins',
  Delete: 'Del',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  BracketLeft: '[',
  BracketRight: ']',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  Backslash: '\\',
}

/**
 * Whether this file has a name for a key, rather than falling back to printing its code.
 *
 * `Space` is a real word for a real key, so "the label equals the code" is not the test; this is.
 */
export function knowsKey(code: string): boolean {
  return code in CODE_LABELS || /^Key[A-Z]$/.test(code) || /^Digit\d$/.test(code)
}

/**
 * What a standard controller calls each button, in the W3C order that `navigator.getGamepads()`
 * reports. Xbox layout, because that is what a browser says a PS4/PS5/Switch pad's buttons are.
 */
export const PAD_GLYPHS: readonly string[] = [
  'A',
  'B',
  'X',
  'Y',
  'LB',
  'RB',
  'LT',
  'RT',
  'Back',
  'Start',
  'L3',
  'R3',
  'D↑',
  'D↓',
  'D←',
  'D→',
]

/**
 * The on-screen buttons `ui/TouchControls.tsx` actually draws, and the word each one wears.
 *
 * Only these exist: sprint, crouch, jump/handbrake, and the two offers (a vehicle within reach,
 * the KICC lift). Anything else has no touch affordance, and the controls card says so rather
 * than inventing a button.
 */
const TOUCH_PROMPTS: Partial<Record<ControlAction, StringKey>> = {
  // Walking is the thumb stick, which the game already calls "Stick" (see `drivingHelpTouch`).
  forward: 'moveStick',
  back: 'moveStick',
  left: 'moveStick',
  right: 'moveStick',
  sprint: 'sprint',
  crouch: 'crouch',
  jump: 'jump',
  enterVehicle: 'drive',
  interact: 'kiccLift',
}

/** Which of several codes for one action gets printed. WASD before arrows, letters before all. */
const CODE_RANKS: readonly [RegExp, number][] = [
  [/^Key[A-Z]$/, 0],
  [/^Digit\d$/, 1],
  [/^(Bracket|Comma|Period|Slash|Semicolon|Quote|Backquote|Minus|Equal|Backslash)/, 2],
  [/^Arrow/, 3],
]

function codeRank(code: string): number {
  for (const [pattern, rank] of CODE_RANKS) if (pattern.test(code)) return rank
  return 4
}

/** The name of one `event.code`, or the code itself if this table does not know it. */
export function keyLabel(code: string): string {
  const named = CODE_LABELS[code]
  if (named) return named
  const letter = /^Key([A-Z])$/.exec(code)
  if (letter) return letter[1]
  const digit = /^Digit(\d)$/.exec(code)
  if (digit) return digit[1]
  return code
}

/** Every key that fires `action`, best-looking first, with `Shift`/`Shift` collapsed to one. */
export function keysFor(action: HeldAction | TapAction): string[] {
  const codes = [
    ...Object.keys(HELD_KEYS).filter((code) => HELD_KEYS[code] === action),
    ...Object.keys(TAP_KEYS).filter((code) => TAP_KEYS[code] === action),
  ]
  codes.sort((a, b) => codeRank(a) - codeRank(b) || a.localeCompare(b))
  const labels: string[] = []
  for (const code of codes) {
    const label = keyLabel(code)
    if (!labels.includes(label)) labels.push(label)
  }
  return labels
}

/** Every controller button that fires `action`, lowest index first. */
export function padButtonsFor(action: ControlAction): number[] {
  const found: number[] = []
  for (const [index, mapped] of Object.entries(PAD_BUTTONS)) {
    if (mapped === action) found.push(Number(index))
  }
  for (const [index, mapped] of Object.entries(PAD_TAPS)) {
    if (mapped === action) found.push(Number(index))
  }
  for (const [index, mapped] of Object.entries(PAD_MENU)) {
    if (mapped === action) found.push(Number(index))
  }
  return found.sort((a, b) => a - b)
}

/** The prompt for `action` on `device`, or null when that device simply cannot do it. */
export function promptFor(action: ControlAction, device: PromptDevice): Prompt | null {
  if (device === 'keyboard') {
    if (action === 'pause') return { kind: 'key', glyph: 'Esc' }
    const keys = keysFor(action as HeldAction | TapAction)
    return keys.length ? { kind: 'key', glyph: keys[0]! } : null
  }
  if (device === 'pad') {
    const buttons = padButtonsFor(action)
    const index = buttons[0]
    if (index !== undefined) {
      const glyph = PAD_GLYPHS[index]
      // A binding to a button this table does not name would print an empty cap, which reads as a
      // game that has forgotten the controller exists.
      return glyph ? { kind: 'pad', glyph } : null
    }
    const axis = PAD_AXES[action]
    return axis ? { kind: 'pad', glyph: axis } : null
  }
  const labelKey = TOUCH_PROMPTS[action]
  return labelKey ? { kind: 'button', glyph: '', labelKey } : null
}

/**
 * The first glyph to show for `action`, on whichever device the player is using.
 *
 * `fallback` covers the actions that only a keyboard has: printing `Esc` for a controller player
 * would be a lie, so the caller says what to say instead ("the Settings menu").
 */
export function promptText(action: ControlAction, device: PromptDevice, fallback = ''): string {
  const prompt = promptFor(action, device)
  if (prompt) return prompt.glyph
  return fallback
}

/** One prompt as a word: the glyph for a key or a button, the label for a thing on the glass. */
export function hintText(
  action: ControlAction,
  device: PromptDevice,
  word: (key: StringKey) => string,
): string {
  const prompt = promptFor(action, device)
  if (!prompt) return ''
  return prompt.labelKey ? word(prompt.labelKey) : prompt.glyph
}

/**
 * The first-time driving hint, for the device in hand.
 *
 * This used to be a sentence with `W S A D Space F` written into it. That is exactly the kind of
 * string that goes quiet: the bindings move, the translation stays behind, and the player is told to
 * press a key that boards a matatu. Composing it from the tables means the words are translated and
 * the keys are not — because the keys are not ours to translate.
 *
 * Touch keeps its own string: on a phone the sentence describes sticks and buttons that are already
 * on the glass, and there is nothing to name.
 */
export function drivingHint(device: PromptDevice, word: (key: StringKey) => string): string {
  if (device === 'touch') return word('drivingHelpTouch')
  const at = (action: ControlAction): string => hintText(action, device, word)
  if (device === 'pad') {
    return [
      `${at('forward')} ${word('drive')}`,
      `${at('jump')} ${word('handbrake')}`,
      `${at('enterVehicle')} ${word('getOut')}`,
    ].join(' · ')
  }
  return [
    `${at('forward')} ${at('back')} ${word('drive')}`,
    `${at('left')} ${at('right')} ${word('steer')}`,
    `${at('jump')} ${word('handbrake')}`,
    `${at('enterVehicle')} ${word('getOut')}`,
  ].join(' · ')
}

/**
 * Which device the prompts should speak for.
 *
 * A controller beats a touchscreen: a phone with a pad in hand still shows the on-screen thumb
 * controls, but the next prompt the player reads has to name the button they are about to press.
 */
export function pickDevice(seen: { touch: boolean; pad: boolean }): PromptDevice {
  if (seen.pad) return 'pad'
  if (seen.touch) return 'touch'
  return 'keyboard'
}

/** Every action a controller can fire, taken from the bindings themselves. */
export function padBoundActions(): Set<string> {
  const actions = new Set<string>()
  for (const action of Object.values(PAD_BUTTONS)) actions.add(action)
  for (const action of Object.values(PAD_TAPS)) actions.add(action)
  for (const action of Object.values(PAD_MENU)) actions.add(action)
  return actions
}

/**
 * Movements a controller has on a stick rather than on a button. `input/gamepad.ts` decodes axes,
 * which is why they appear nowhere in `PAD_BUTTONS`; the card still has to name them.
 */
const PAD_AXES: Partial<Record<ControlAction, string>> = {
  forward: 'Left stick',
  back: 'Left stick',
  left: 'Left stick',
  right: 'Left stick',
}

/**
 * Keys with no controller button, and why that is fine.
 *
 * This list is checked against the bindings by `prompts.test.ts` in both directions: a key-only
 * action that is not named here fails, and one named here that *does* have a button fails. So the
 * set cannot grow by accident when someone adds a binding to `TAP_KEYS` and forgets the pad.
 */
export const PAD_OMITTED: Partial<Record<ControlAction, string>> = {
  hud: 'Settings has a HUD switch, and H is there for whoever has a keyboard.',
  quality: 'Settings, and O for a keyboard.',
  haze: 'Settings, and L for a keyboard.',
  weather: 'Settings, and Y for a keyboard.',
  night: 'Settings, and N for a keyboard.',
  timeBack: 'Settings, and [ for a keyboard.',
  timeForward: 'Settings, and ] for a keyboard.',
  engineVoice: 'Settings, and V for a keyboard.',
  streetAudio: 'Settings, and X for a keyboard.',
  fullscreen: 'The browser does this, and U for a keyboard.',
  liftUp: 'The lift picks the other landing by itself; PgUp only overrides it.',
  liftDown: 'The lift picks the other landing by itself; PgDn only overrides it.',
  nganyaMusic: 'Settings, and M for a keyboard.',
  droneTour: 'Started from the toolbar, and P for a keyboard.',
  groundTour: 'Only worth pressing at the ground: Z for a keyboard, and no pad button yet.',
  reconPulse: 'Nothing is bound to this yet: it is a reserved key in the table.',
}

/**
 * Why an action cannot be fired on a controller: a stick, an omission with a reason, or nothing
 * at all. `null` means the pad can do it, so there is nothing to explain.
 */
export function padGap(action: ControlAction): string | null {
  if (padButtonsFor(action).length) return null
  if (PAD_AXES[action]) return PAD_AXES[action]!
  return PAD_OMITTED[action] ?? null
}

/** Keys the tables bind, plus the ones held locally, so a card can check its own labels. */
export function boundKeyLabels(): string[] {
  const labels = new Set<string>()
  for (const code of [...Object.keys(HELD_KEYS), ...Object.keys(TAP_KEYS)]) {
    labels.add(keyLabel(code))
  }
  for (const code of Object.keys(OFF_TABLE_KEYS)) labels.add(keyLabel(code))
  return [...labels]
}

/** Every action the game listens for, whatever the device. Used to check nothing is unexplained. */
export function allActions(): ControlAction[] {
  const actions = new Set<ControlAction>()
  for (const action of Object.values(HELD_KEYS)) actions.add(action)
  for (const action of Object.values(TAP_KEYS)) actions.add(action)
  actions.add('pause')
  return [...actions]
}

/** A line of the controls card, with the prompts for one device already looked up. */
export interface CardRow {
  label: string
  /** Every control that does this, deduplicated: four movement keys are still one stick. */
  prompts: Prompt[]
  /** True when this device has no way to do it, which the card shows as a dash. */
  unavailable: boolean
  /** The feature is not in yet. */
  soon: boolean
}

/**
 * The controls card, for whichever device the player is holding.
 *
 * `config/controls.ts` holds the rows as *actions*; the glyphs come from the bindings themselves. So
 * a row cannot advertise a key the game stopped listening for, and a controller player reads `LB`
 * where a keyboard player reads `E` — the same row, the same meaning, three devices.
 */
export function helpRows(device: PromptDevice, driving = false): CardRow[] {
  const table: readonly ControlsRow[] = driving ? DRIVING_HELP : CONTROLS_HELP
  return table.map((row) => {
    const prompts: Prompt[] = []
    const add = (prompt: Prompt | null): void => {
      if (!prompt) return
      const key = `${prompt.kind}:${prompt.glyph}:${prompt.labelKey ?? ''}`
      if (!prompts.some((seen) => `${seen.kind}:${seen.glyph}:${seen.labelKey ?? ''}` === key)) {
        prompts.push(prompt)
      }
    }
    for (const action of row.actions ?? []) add(promptFor(action, device))
    // Off-table keys only exist where they are listened for, which is a keyboard. `deviceFor` is the
    // same function the rest of the HUD uses, so the card cannot promise a pad a punch.
    if (device === 'keyboard') {
      for (const code of row.offTable ?? []) add({ kind: 'key', glyph: keyLabel(code) })
    }
    const manual = row.manual?.[device]
    if (manual) add({ kind: 'prose', glyph: manual })
    return {
      label: row.label,
      prompts,
      unavailable: prompts.length === 0,
      soon: row.soon ?? false,
    }
  })
}

/** What to print for a row: the glyphs, or an em dash when this device cannot do it. */
export function cardText(
  row: CardRow,
  touchWord?: (key: NonNullable<Prompt['labelKey']>) => string,
): string {
  if (row.unavailable) return '—'
  return row.prompts
    .map((prompt) =>
      prompt.labelKey ? (touchWord ? touchWord(prompt.labelKey) : prompt.labelKey) : prompt.glyph,
    )
    .join(' ')
}
