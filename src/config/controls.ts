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
  | 'droneTour'
  | 'groundTour'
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
  // The cinema tour used to listen for P on its own, outside this table, which is how a key
  // ends up printed on a button and honoured by nothing when the game is paused.
  KeyP: 'droneTour',
  // The stadium tour, next to the cinema tour rather than on a key of its own legend: P flies the
  // skyline, Z walks a ground. Both go through this table so the pause guards and the controls card
  // see the same press — the brief asked for KeyT, which is the teleport map.
  KeyZ: 'groundTour',
}

/**
 * Keys a component listens for on its own, without going through the tables above.
 *
 * The table is meant to be the only place a binding lives, and `scripts/input-table.test.ts` fails
 * if another `event.code` comparison shows up in `src/` that is not bound here or named below. These
 * are the exceptions that exist today, each with the reason it stayed local: the browser keeps
 * Escape to itself during pointer lock, melee is read against the animation state frame by frame,
 * and `R` means something only inside a cockpit. Every one of them is a prompt the HUD cannot
 * derive from a table, which is why they are written down rather than discovered.
 */
export const OFF_TABLE_KEYS: Record<string, string> = {
  Escape:
    'Pause, listened for in game/actions.ts. While the pointer is locked the browser keeps Escape for itself, so it cannot arrive through the table.',
  KeyJ: 'Punch, decoded in player/PlayerModel.tsx against the combat state machine.',
  KeyK: 'High kick, same place.',
  KeyR: 'Rotorcraft engine, world/Eurocopter5YTXM.tsx. No pad button, no phone button.',
}

/** Every name the game listens for, from the tables plus the exceptions above. */
export function listenedCodes(): string[] {
  return [...Object.keys(HELD_KEYS), ...Object.keys(TAP_KEYS), ...Object.keys(OFF_TABLE_KEYS)]
}

/**
 * One line of the controls card.
 *
 * A row names the *action*, and `input/prompts.ts` prints whatever key, button or thumb movement the
 * tables above currently bind for it. That is why no row carries a key string: a card that remembers
 * `F` is a card that can be wrong, and it was — the row for the drone tour advertised `P` for a key
 * the table had never heard of, because a component was listening for it on its own.
 */
export interface ControlsRow {
  label: string
  /** The bindings to print. More than one means "any of these", as with the lift floors. */
  actions?: readonly (HeldAction | TapAction | MenuAction)[]
  /**
   * A control with no action behind it: the mouse, or a swipe. Nothing is promised for a device that
   * the row does not mention.
   */
  manual?: { keyboard?: string; pad?: string; touch?: string }
  /**
   * A key held outside the tables (see `OFF_TABLE_KEYS`), printed as a key cap on a keyboard and as
   * nothing anywhere else — which is the truth: punch has no button on a controller.
   */
  offTable?: readonly string[]
  /** The feature is not in yet, so the row is printed greyed out. */
  soon?: boolean
}

/** On foot. The order is the order of the card: what you do first, at the top. */
export const CONTROLS_HELP: readonly ControlsRow[] = [
  // The order is the diamond the keys make, not the order the actions are declared: the card prints
  // its prompts in this order, and W A S D is what a player looks for.
  { label: 'Move', actions: ['forward', 'left', 'back', 'right'] },
  {
    label: 'Look around',
    manual: { keyboard: 'Mouse', pad: 'Right stick', touch: 'Drag the right side' },
  },
  { label: 'Sprint', actions: ['sprint'] },
  { label: 'Jump', actions: ['jump'] },
  { label: 'Duck', actions: ['crouch'] },
  { label: 'Punch', offTable: ['KeyJ'] },
  { label: 'High kick', offTable: ['KeyK'] },
  { label: 'Drive / get out', actions: ['enterVehicle'] },
  { label: 'Ride the KICC lift', actions: ['interact'] },
  { label: 'Lift: choose a floor', actions: ['liftUp', 'liftDown'] },
  { label: 'Board a Nganya ride', actions: ['nganyaRide'] },
  { label: 'Nganya music', actions: ['nganyaMusic'] },
  { label: 'Teleport / map', actions: ['teleport'] },
  { label: 'Camera', actions: ['camera'] },
  { label: 'Drone tour', actions: ['droneTour'] },
  { label: 'Stadium tour', actions: ['groundTour'] },
  { label: 'Cycle car engine voice', actions: ['engineVoice'] },
  { label: 'Nairobi street audio', actions: ['streetAudio'] },
  { label: 'Time of day', actions: ['timeBack', 'timeForward'] },
  { label: 'Air', actions: ['haze'] },
  { label: 'Weather', actions: ['weather'] },
  { label: 'Day / night', actions: ['night'] },
  { label: 'Graphics', actions: ['quality'] },
  { label: 'Hide HUD', actions: ['hud'] },
  { label: 'Fullscreen', actions: ['fullscreen'] },
  { label: 'Pause', actions: ['pause'] },
]

/** At the wheel. The same actions, with the words a driver looks for. */
export const DRIVING_HELP: readonly ControlsRow[] = [
  { label: 'Drive / brake', actions: ['forward', 'back'] },
  { label: 'Steer', actions: ['left', 'right'] },
  { label: 'Handbrake', actions: ['jump'] },
  { label: 'Get out', actions: ['enterVehicle'] },
  {
    label: 'Look around',
    manual: { keyboard: 'Mouse', pad: 'Right stick', touch: 'Drag the right side' },
  },
  { label: 'Cycle car engine voice', actions: ['engineVoice'] },
  { label: 'Nairobi street audio', actions: ['streetAudio'] },
  { label: 'Camera', actions: ['camera'] },
  { label: 'Teleport / map', actions: ['teleport'] },
  { label: 'Pause', actions: ['pause'] },
]
