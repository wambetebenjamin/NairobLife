/**
 * Key bindings, in one table. The input system reads it to react to keys, and the HUD
 * reads it to print the controls help, so the two can never disagree.
 *
 * Codes are KeyboardEvent.code values: physical keys, so WASD stays WASD on AZERTY.
 * Ctrl is deliberately unused: Ctrl+W closes the tab even while the pointer is locked.
 *
 * A connected controller is decoded in `input/gamepad.ts` and written into the same state,
 * so nothing downstream knows which device the player is using.
 */

export type HeldAction = 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'crouch' | 'jump'

export type TapAction =
  | 'teleport'
  | 'camera'
  | 'engineVoice'
  | 'streetAudio'
  | 'hud'
  | 'quality'
  | 'haze'
  | 'weather'
  | 'night'
  | 'timeBack'
  | 'timeForward'
  | 'fullscreen'
  | 'enterVehicle'
  | 'interact'
  | 'liftUp'
  | 'liftDown'
  | 'nganyaRide'
  | 'nganyaMusic'
  // Reserved for a later phase so muscle memory carries over.
  | 'reconPulse'

export const HELD_KEYS: Record<string, HeldAction> = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyC: 'crouch',
  Space: 'jump',
}

/**
 * Actions that work the menu as well as the game, so they are not `TapAction`s: a pause
 * that only worked while playing could never resume.
 */
export type MenuAction = 'pause'

export const TAP_KEYS: Record<string, TapAction> = {
  KeyT: 'teleport',
  KeyM: 'nganyaMusic',
  KeyB: 'camera',
  KeyV: 'engineVoice',
  KeyX: 'streetAudio',
  KeyH: 'hud',
  KeyG: 'nganyaRide',
  KeyO: 'quality',
  KeyL: 'haze',
  KeyN: 'night',
  KeyY: 'weather',
  BracketLeft: 'timeBack',
  BracketRight: 'timeForward',
  KeyU: 'fullscreen',
  KeyF: 'enterVehicle',
  // E is the general "use what is in front of you" key. The KICC lift is the first thing
  // that answers to it, and the lift takes it through this table rather than listening for
  // the key itself, so a paused game, an open map or a controller cannot be missed.
  KeyE: 'interact',
  PageUp: 'liftUp',
  PageDown: 'liftDown',
  KeyQ: 'reconPulse',
}

export interface ControlsRow {
  keys: string[]
  label: string
  /** Greyed out until its phase ships. */
  soon?: boolean
}

/** What the controls card shows on foot. The first rows are the ones the HUD keeps on screen. */
export const CONTROLS_HELP: readonly ControlsRow[] = [
  { keys: ['W', 'A', 'S', 'D'], label: 'Move' },
  { keys: ['Mouse'], label: 'Look' },
  { keys: ['Shift'], label: 'Sprint' },
  { keys: ['Space'], label: 'Jump' },
  { keys: ['J'], label: 'Punch' },
  { keys: ['K'], label: 'High kick' },
  { keys: ['F'], label: 'Drive / get out' },
  { keys: ['E'], label: 'Ride the KICC lift' },
  { keys: ['PgUp', 'PgDn'], label: 'Lift: choose a floor' },
  { keys: ['C'], label: 'Crouch' },
  { keys: ['T'], label: 'Teleport / map' },
  { keys: ['V'], label: 'Cycle car engine voice' },
  { keys: ['X'], label: 'Toggle Nairobi street audio' },
  { keys: ['B'], label: 'Camera' },
  { keys: ['[', ']'], label: 'Time of day' },
  { keys: ['L'], label: 'Haze' },
  { keys: ['N'], label: 'Toggle day / night' },
  { keys: ['Y'], label: 'Weather' },
  { keys: ['G'], label: 'Board Nganya' },
  { keys: ['M'], label: 'Nganya music' },
  { keys: ['P'], label: 'Optional drone tour' },
  { keys: ['O'], label: 'Graphics' },
  { keys: ['H'], label: 'Hide HUD' },
  { keys: ['U'], label: 'Fullscreen' },
  { keys: ['Esc'], label: 'Pause' },
  { keys: ['Pad'], label: 'Controller' },
]

/** The same keys at the wheel: what the HUD shows instead while driving. */
export const DRIVING_HELP: readonly ControlsRow[] = [
  { keys: ['W', 'S'], label: 'Drive / brake' },
  { keys: ['A', 'D'], label: 'Steer' },
  { keys: ['Space'], label: 'Handbrake' },
  { keys: ['F'], label: 'Get out' },
  { keys: ['Mouse'], label: 'Look around' },
  { keys: ['V'], label: 'Cycle car engine voice' },
  { keys: ['X'], label: 'Toggle Nairobi street audio' },
  { keys: ['B'], label: 'Camera' },
  { keys: ['T'], label: 'Teleport / map' }
]
