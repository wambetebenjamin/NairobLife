/**
 * Things the player can do that are bigger than moving: start, pause, teleport, change
 * a setting from the keyboard. Menus, HUD buttons and key presses all call these, so
 * each action behaves the same wherever it is triggered from.
 */
import type { TapAction } from '../config/controls'
import type { CarVoiceMode } from '../audio/useCarEngineVoices'
import { TIME } from '../config/game'
import { getLandmark, type Landmark } from '../config/landmarks'
import { translate, type StringKey } from '../config/strings'
import { attachKeyboard, input } from '../input/input'
import { attachPointer } from '../input/pointer'
import { resolveLandmark } from '../player/teleport'
import { FOOTPRINT, STADIUM } from '../world/talantaStadium'
import { HAZE_ORDER, QUALITY_ORDER, WEATHER_ORDER, cycle, useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { buildRideNetwork, planRide, type RideRoute } from '../vehicles/ride/routes'

let canvas: HTMLCanvasElement | null = null
let welcomed = false

const game = () => useGame.getState()
const t = (key: StringKey) => translate(game().settings.language, key)

// ------------------------------------------------------------------ pointer lock

function lockPointer(): void {
  if (!canvas || game().touch || document.pointerLockElement === canvas) return
  try {
    // Newer browsers return a promise. It rejects if the player pressed Esc a moment
    // ago or the page is embedded without permission; the game then runs in
    // click-and-drag mode and the HUD says so.
    const pending = canvas.requestPointerLock() as Promise<void> | undefined
    pending?.catch(() => {})
  } catch {
    /* same as a rejection */
  }
}

function unlockPointer(): void {
  if (document.pointerLockElement) document.exitPointerLock()
}

// ------------------------------------------------------------------ flow

/** Cut to black, then fade back in: hides camera jumps. */
function curtain(holdMs: number, then?: () => void): void {
  game().setCurtain(true)
  window.setTimeout(() => {
    game().setCurtain(false)
    then?.()
  }, holdMs)
}

export function startGame(): void {
  if (!game().sceneReady) return
  lockPointer()
  curtain(90)
  game().setPhase('playing')
  if (!welcomed) {
    welcomed = true
    game().toast(`${t('welcome')} · KICC, City Square`)
  }
}

export function pauseGame(): void {
  if (game().phase !== 'playing') return
  game().setPhase('paused')
  unlockPointer()
}

export function resumeGame(): void {
  if (game().phase !== 'paused') return
  game().setPhase('playing')
  if (!runtime.ride) lockPointer()
}

export function quitToMenu(): void {
  if (runtime.ride) finishRide(false)
  curtain(90)
  game().setPhase('menu')
  unlockPointer()
}

export function openTeleport(): void {
  if (game().phase !== 'playing' || runtime.ride) return
  game().setTeleportOpen(true)
  unlockPointer()
}

export function closeTeleport(): void {
  game().setTeleportOpen(false)
  if (game().phase === 'playing' && !runtime.ride) lockPointer()
}

export function teleportTo(landmark: Landmark): void {
  const zone = game().zone
  if (!zone || landmark.zone !== zone.id) return
  if (game().phase === 'paused') game().setPhase('playing')
  closeTeleport()
  runtime.teleport = resolveLandmark(landmark, zone)
  // Hold the curtain until the physics has moved the player and the camera has caught up.
  curtain(220, () => game().toast(`${t('arrived')} ${landmark.name}`))
}

export function teleportToId(id: string): void {
  const landmark = getLandmark(id)
  if (landmark) teleportTo(landmark)
}

/** Ride an imaginary shuttle between mapped stages, over the one-way road graph. */
export function beginRide(route: RideRoute): void {
  const zone = game().zone
  if (!zone || runtime.ride || runtime.driving >= 0) {
    game().toast('Leave your vehicle before taking a matatu ride.')
    return
  }
  const p = runtime.player
  const [x, z] = zone.index.safeSpawn(route.to.x, route.to.z)
  runtime.ride = {
    route,
    distance: 0,
    // Compress a real street journey into a watchable 18–45 second tour.
    speed: route.length / Math.max(18, Math.min(45, route.length / 22)),
    origin: { x: p.x, y: p.y, z: p.z, yaw: runtime.camera.yaw, onTop: false },
    destination: { x, z, yaw: runtime.camera.yaw, onTop: false },
  }
  game().setRide({ from: route.from.name, to: route.to.name })
  game().setNganyaMusic(true)
  if (game().phase === 'paused') game().setPhase('playing')
  closeTeleport()
  unlockPointer()
  input.reset()
  curtain(180)
}

/** Board the nearest mapped Nganya stage and ride to the shortest useful reachable stage. */
export function boardNganya(): void {
  const zone = game().zone
  if (game().phase !== 'playing' || !zone || runtime.driving >= 0 || runtime.flight) return
  if (runtime.ride) {
    finishRide(false)
    return
  }
  const network = buildRideNetwork(zone.file)
  const player = runtime.player
  const from = network.stops.reduce<(typeof network.stops)[number] | null>((best, stop) => {
    const distance = Math.hypot(stop.x - player.x, stop.z - player.z)
    return distance < Math.hypot((best?.x ?? Infinity) - player.x, (best?.z ?? Infinity) - player.z)
      ? stop
      : best
  }, null)
  if (!from || Math.hypot(from.x - player.x, from.z - player.z) > 90) {
    game().toast('Move closer to a mapped Nganya stage to board.')
    return
  }
  const routes = network.stops
    .filter((to) => to.id !== from.id)
    .map((to) => planRide(network.graph, from, to))
    .filter((route): route is RideRoute => !!route && route.length > 500)
    .sort((a, b) => a.length - b.length)
  if (!routes.length) {
    game().toast('No connected Nganya stage is nearby.')
    return
  }
  beginRide(routes[0])
}

/** The two guided camera moves are exclusive: one camera, one tour at a time. */
export function toggleDroneTour(): void {
  const state = game()
  if (state.phase !== 'playing' || runtime.flight || runtime.driving >= 0 || runtime.ride) return
  const next = !state.droneTourActive
  if (next) state.setGroundTourActive(false)
  state.setDroneTourActive(next)
}

/**
 * The Talanta Stadium tour: street, shield ribs, east gate, tunnel, centre spot, canopy.
 *
 * It answers only when the player is at the ground, which is the difference between a tour and a
 * cutscene: the way to see it is to drive or travel to the east gate. The route is `TOUR.stops` in
 * `world/talantaStadium.ts`, where a test can check that it actually passes through those places.
 */
export function toggleGroundTour(): void {
  const state = game()
  if (state.phase !== 'playing' || runtime.flight || runtime.driving >= 0 || runtime.ride) return
  if (state.groundTourActive) {
    state.setGroundTourActive(false)
    return
  }
  const reach = FOOTPRINT.x + 190
  const distance = Math.hypot(runtime.player.x - STADIUM.x, runtime.player.z - STADIUM.z)
  if (distance > reach) {
    game().toast(
      `Talanta Sports City is ${Math.round(distance / 100) / 10} km out. Travel there first.`,
    )
    return
  }
  state.setDroneTourActive(false)
  state.setGroundTourActive(true)
}

export function toggleNganyaMusic(): void {
  if (!runtime.ride) {
    game().toast('Board a Nganya ride first to use its bass audio.')
    return
  }
  game().setNganyaMusic(!game().nganyaMusic)
}

/** Arrive now, or cancel and return to where the ride was requested. */
export function finishRide(arrive: boolean): void {
  const ride = runtime.ride
  if (!ride) return
  runtime.teleport = arrive ? ride.destination : ride.origin
  runtime.ride = null
  game().setRide(null)
  game().setNganyaMusic(false)
  input.reset()
  curtain(220, () => game().toast(arrive ? `Arrived: ${ride.route.to.name}` : 'Ride cancelled'))
}

// ------------------------------------------------------------------ quick settings

export function cycleQuality(): void {
  const quality = cycle(QUALITY_ORDER, game().settings.quality)
  game().updateSettings({ quality })
  const label = {
    auto: 'qualityAuto',
    high: 'qualityHigh',
    medium: 'qualityMedium',
    low: 'qualityLow',
  } as const
  game().toast(`${t('quality')}: ${t(label[quality])}`)
}

export function cycleWeather(): void {
  const weather = cycle(WEATHER_ORDER, game().settings.weather)
  game().updateSettings({ weather })
  const label = {
    season: 'weatherSeason',
    'long-rains': 'weatherLongRains',
    'short-rains': 'weatherShortRains',
    off: 'weatherOff',
  } as const
  game().toast(`${t('weather')}: ${t(label[weather])}`)
}

export function cycleHaze(): void {
  const haze = cycle(HAZE_ORDER, game().settings.haze)
  game().updateSettings({ haze })
  const label = { clear: 'hazeClear', hazy: 'hazeHazy', dusty: 'hazeDusty' } as const
  game().toast(`${t('haze')}: ${t(label[haze])}`)
}

export function toggleCamera(): void {
  const cameraMode = game().settings.cameraMode === 'third' ? 'first' : 'third'
  game().updateSettings({ cameraMode })
  game().toast(t(cameraMode === 'first' ? 'cameraFirst' : 'cameraThird'))
}

export function toggleHud(): void {
  game().updateSettings({ showHud: !game().settings.showHud })
}

/** Toggle a clear daylight or Nairobi night view without waiting for the clock. */
export function toggleNight(): void {
  const daylight = runtime.time >= 6 && runtime.time < 18
  runtime.time = daylight ? 20 : 12
  game().toast(daylight ? 'Nairobi night' : 'Nairobi day')
}

/** Jump the clock: handy for seeing the city at dusk without waiting for it. */
export function shiftTime(hours: number): void {
  runtime.time = (((runtime.time + hours) % 24) + 24) % 24
}

export function resetTime(): void {
  runtime.time = TIME.startHour
}

/**
 * Get into the nearest vehicle, or out of the one being driven. The fleet decides which
 * on its next physics step (vehicles/driving.ts); this only passes on the request.
 */
export function enterOrExitVehicle(): void {
  if (game().phase === 'playing' && !runtime.ride) runtime.enterExit = true
}

/**
 * Ride the lift the player is standing at. The lift itself decides where the cab is and whether
 * anybody is close enough to board; this only passes the request on, exactly as
 * `enterOrExitVehicle` does for a car.
 */
export function rideLift(): void {
  if (game().phase === 'playing' && !game().ride) runtime.liftButton = true
}

/** PageUp/PageDown at a lift: ask for a floor `steps` away from the one being served. */
export function requestLiftFloor(steps: number): void {
  if (game().phase === 'playing' && !game().ride) runtime.liftFloor += Math.sign(steps)
}

const CAR_VOICES: readonly CarVoiceMode[] = ['OFF', 'SUBARU_BOXER', 'POLICE_V8']
export function toggleNairobiStreetAudio(): void {
  const state = game()
  const enabled = !state.streetAudioEnabled
  state.setStreetAudioEnabled(enabled)
  state.toast(`Nairobi street audio ${enabled ? 'on' : 'off'}`)
}

export function cycleCarEngineVoice(): void {
  const state = game()
  const next = CAR_VOICES[(CAR_VOICES.indexOf(state.carVoice) + 1) % CAR_VOICES.length]
  state.setCarVoice(next)
  state.toast(`Car voice: ${next === 'OFF' ? 'Off' : next.replace('_', ' ')}`)
}

export function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen?.().catch(() => {})
}

// ------------------------------------------------------------------ wiring

function onTap(action: TapAction): void {
  if (game().phase !== 'playing' || runtime.ride) return
  if (game().teleportOpen) {
    if (action === 'teleport') closeTeleport()
    return
  }
  switch (action) {
    case 'teleport':
      return openTeleport()
    case 'camera':
      return toggleCamera()
    case 'engineVoice':
      return cycleCarEngineVoice()
    case 'streetAudio':
      return toggleNairobiStreetAudio()
    case 'hud':
      return toggleHud()
    case 'quality':
      return cycleQuality()
    case 'haze':
      return cycleHaze()
    case 'weather':
      return cycleWeather()
    case 'night':
      return toggleNight()
    case 'timeBack':
      return shiftTime(-1)
    case 'timeForward':
      return shiftTime(1)
    case 'fullscreen':
      return toggleFullscreen()
    case 'enterVehicle':
      return enterOrExitVehicle()
    case 'interact':
      return rideLift()
    case 'liftUp':
      return requestLiftFloor(1)
    case 'liftDown':
      return requestLiftFloor(-1)
    case 'nganyaRide':
      return boardNganya()
    case 'nganyaMusic':
      return toggleNganyaMusic()
    case 'droneTour':
      return toggleDroneTour()
    case 'groundTour':
      return toggleGroundTour()
    case 'reconPulse':
      // TODO(gameplay): reserved for a scan/ping ability in later modes.
      return
  }
}

/**
 * The pause toggle, shared by Escape and by a controller's Start button. Escape's own
 * handler cannot be reused: the browser keeps the key while the pointer is locked.
 */
export function togglePause(): void {
  const state = game()
  if (state.teleportOpen) closeTeleport()
  else if (state.phase === 'playing') pauseGame()
  else if (state.phase === 'paused' && !state.settingsOpen) resumeGame()
}

function onEscape(event: KeyboardEvent): void {
  if (event.code !== 'Escape') return
  // While the mouse is locked the browser keeps Esc for itself and we hear about it
  // through onLockChange instead. This handler covers every other case.
  const state = game()
  if (state.teleportOpen) closeTeleport()
  else if (state.phase === 'playing') pauseGame()
  else if (state.phase === 'paused' && !state.settingsOpen) resumeGame()
  else if (state.settingsOpen) state.setSettingsOpen(false)
}

/**
 * Connect the game to the page: keyboard, mouse, and the rules for when gameplay input
 * counts. Called once when the 3D canvas exists; returns a cleanup function.
 */
export function attachGame(element: HTMLCanvasElement): () => void {
  canvas = element

  const detachKeyboard = attachKeyboard()
  const detachPointer = attachPointer(element, {
    onLockChange(locked) {
      const state = game()
      state.setPointerLocked(locked)
      // Losing the lock while playing means the player pressed Esc (or left the window).
      if (
        !locked &&
        state.phase === 'playing' &&
        !state.teleportOpen &&
        !state.touch &&
        !state.ride
      )
        pauseGame()
    },
    onCanvasClick() {
      if (game().phase === 'playing' && !game().teleportOpen && !runtime.ride) lockPointer()
    },
  })
  const offTap = input.onTap(onTap)
  // A controller's Start button pauses and resumes, since a pad has no Escape key.
  const offMenu = input.onMenu((action) => {
    if (action === 'pause') togglePause()
  })
  window.addEventListener('keydown', onEscape)

  // Gameplay input counts only while actually playing with no menu on top.
  const sync = () =>
    input.setEnabled(game().phase === 'playing' && !game().teleportOpen && !runtime.ride)
  sync()
  const unsubscribe = useGame.subscribe(sync)

  // Phones and tablets: the first touch switches the HUD to on-screen controls.
  const onTouch = () => game().setTouch(true)
  window.addEventListener('touchstart', onTouch, { once: true, passive: true })

  // Pause when the tab is hidden, so the clock and the player do not run on unseen.
  const onVisibility = () => {
    if (document.hidden) pauseGame()
  }
  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    detachKeyboard()
    detachPointer()
    offTap()
    offMenu()
    unsubscribe()
    window.removeEventListener('keydown', onEscape)
    window.removeEventListener('touchstart', onTouch)
    document.removeEventListener('visibilitychange', onVisibility)
    canvas = null
  }
}
