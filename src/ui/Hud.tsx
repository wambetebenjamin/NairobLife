/**
 * The in-game HUD: toolbar (top right), street name over the radar (bottom left), the instrument
 * cluster (bottom right), and a prompt above the cluster when there is something within reach.
 *
 * Three rules hold this together, and each has a file behind it:
 *
 *  - **The numbers are the simulation's.** The cluster prints speed, gear and damage from
 *    `ui/dashboard.ts`, which reads the same figures the engine note and the throttle are built from.
 *    A gauge for a number nothing reports is not drawn: there is no boost and no wanted level, so
 *    there is no boost bar and no star strip.
 *  - **The road is not for panels.** Where everything sits is decided by `ui/layout.ts` against the
 *    real viewport, and a panel that would cover the middle of the screen is dropped or degraded
 *    rather than drawn anyway.
 *  - **A prompt names the control the player holds.** `ui/prompts.ts` reads the binding tables, so a
 *    keyboard player is told `F`, a controller player `Y`, and a phone player sees no key at all.
 *
 * The numbers come from state/runtime.ts, which changes every frame. Rather than re-render React 60
 * times a second, the HUD samples it four times a second, and reads the window size only on resize.
 *
 * TODO(sheng): street-level flavour text ("Uko tao", "Hapa ni Archives") on arrival.
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { isRidden, VEHICLES } from '../config/vehicles'
import { BASE_ELEVATION_M, WORLD_ORIGIN } from '../config/zones'
import { compassPoint, createProjection, formatLatLon, yawToBearingDeg } from '../core/geo'
import {
  cycleHaze,
  cycleQuality,
  cycleCarEngineVoice,
  toggleNairobiStreetAudio,
  cycleWeather,
  boardNganya,
  toggleNganyaMusic,
  toggleDroneTour,
  toggleNight,
  openTeleport,
  pauseGame,
  shiftTime,
  toggleCamera,
  toggleFullscreen,
} from '../game/actions'
import { useGame, type VehicleTag } from '../state/gameStore'
import type { MenuAction, TapAction } from '../config/controls'
import { createFootRoute, type FootRoute } from '../game/footRoute'
import { buildRoadGraph } from '../vehicles/traffic/graph'
import {
  CITY_STOP_WORLD,
  STOP_RADIUS_METRES,
  cityStopNavigation,
  useCityChallenge,
} from '../game/cityChallenge'
import { runtime } from '../state/runtime'
import { input } from '../input/input'
import { useQuality } from '../state/gameStore'
import { crash } from '../vehicles/drivingState'
import { legOf, useFares } from '../gameplay/fareMissions'
import { headingFor, useNav } from '../gameplay/navigation'
import {
  damageWords,
  fareReadout,
  gaugesFor,
  walletText,
  warnsAt,
  type FareReadout,
} from './dashboard'
import { revsOf } from '../vehicles/gearing'
import { Cap } from './Caps'
import { ControlsCard } from './ControlsCard'
import { CLUSTER_ROWS, planHud, union, type Box, type HudPlan } from './layout'
import { pickDevice, promptFor, type PromptDevice } from '../input/prompts'
import { OSM_ATTRIBUTION } from '../world/zone/format'
import { formatClock, sunAngle } from '../world/environment/skyModel'
import { GameName } from './GameName'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  FullscreenIcon,
  MoonIcon,
  PauseIcon,
  RainIcon,
  SunIcon,
} from './icons'
import { getMapImage } from './mapImage'
import { Minimap } from './Minimap'
import { nairobiTime } from './nairobiTime'
import { translate, type StringKey } from '../config/strings'
import { useT } from './useT'

const projection = createProjection(WORLD_ORIGIN)
const SAMPLE_MS = 250

/**
 * `env(safe-area-inset-*)` in pixels.
 *
 * A custom property holding an `env()` call reads back as the text `env(...)`, so the only way to get
 * the number into a layout calculation is to put it somewhere the browser resolves: a real property on
 * a throwaway element. Done on resize, which is a handful of times a session.
 */
function safeInsets(): {
  safeTop: number
  safeRight: number
  safeBottom: number
  safeLeft: number
} {
  const probe = document.createElement('div')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px)' +
    ' env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'
  document.body.appendChild(probe)
  const computed = window.getComputedStyle(probe)
  const px = (value: string): number => Number.parseFloat(value) || 0
  const insets = {
    safeTop: px(computed.paddingTop),
    safeRight: px(computed.paddingRight),
    safeBottom: px(computed.paddingBottom),
    safeLeft: px(computed.paddingLeft),
  }
  probe.remove()
  return insets
}

/**
 * The toolbar, in the order it is drawn. `ui/layout.ts` decides how many of these fit along the top
 * of a screen, and `ESSENTIAL_TOOLS` is what survives on a phone; everything trimmed away has a
 * switch in the settings or the pause menu. The ids are the contract with that file.
 */
const TOOLBAR: readonly { id: string; action?: TapAction | MenuAction }[] = [
  { id: 'timeBack', action: 'timeBack' },
  { id: 'haze', action: 'haze' },
  { id: 'weather', action: 'weather' },
  { id: 'night', action: 'night' },
  { id: 'teleport', action: 'teleport' },
  { id: 'voice', action: 'engineVoice' },
  { id: 'street', action: 'streetAudio' },
  { id: 'camera', action: 'camera' },
  { id: 'nganya', action: 'nganyaRide' },
  { id: 'drone', action: 'droneTour' },
  { id: 'music', action: 'nganyaMusic' },
  // The controls card: the only way a player finds out what the other buttons do. No key is bound to
  // it, because the button is on screen and the card itself lists the keys.
  { id: 'help' },
  { id: 'gfx', action: 'quality' },
  { id: 'fullscreen', action: 'fullscreen' },
  { id: 'pause', action: 'pause' },
]
const TOOLBAR_IDS = TOOLBAR.map((tool) => tool.id)

/** What the cluster needs from the frame, sampled rather than subscribed. */
interface Driven {
  kind: keyof typeof VEHICLES
  speed: number
  damage: number | undefined
}

interface Sample {
  street: string
  place: string
  clock: string
  realTime: string
  night: boolean
  speed: number
  bearing: number
  position: string
  altitude: number
  fps: number
  /** The driven vehicle's instruments, or null on foot. */
  driven: Driven | null
  /** Which device to name in the prompts. */
  device: PromptDevice
  /** The wallet, and whichever of the two jobs is asking for the line. */
  fare: FareReadout
}

/** The wallet line, from the two optional-activity stores and where the player now is. */
function readFareLine(x: number, z: number): FareReadout {
  const fares = useFares.getState()
  return fareReadout(fares, legOf(fares), useNav.getState(), { x, z })
}

/**
 * How often the route to a dropped pin is re-worked.
 *
 * The street tree only has to be rebuilt when the pin moves, but the route through it changes with
 * every step the player takes. Half a second is the compromise: quicker than a driver turns, slower
 * than the 4 Hz the rest of the HUD already samples at.
 */
const GUIDANCE_MS = 500

const ToolScope = createContext<{
  tools: string[]
  keys: boolean
  device: PromptDevice
} | null>(null)

export function Hud() {
  const t = useT()
  const language = useGame((state) => state.settings.language)
  const word = (key: StringKey): string => translate(language, key)
  const zone = useGame((state) => state.zone)
  const showHud = useGame((state) => state.settings.showHud)
  const largeHud = useGame((state) => state.settings.largeHud)
  const colourBlindMap = useGame((state) => state.settings.colourBlindMap)
  const haze = useGame((state) => state.settings.haze)
  const weather = useGame((state) => state.settings.weather)
  const touch = useGame((state) => state.touch)
  const pointerLocked = useGame((state) => state.pointerLocked)
  const teleportOpen = useGame((state) => state.teleportOpen)
  const driving = useGame((state) => state.driving)
  const ride = useGame((state) => state.ride)
  const nganyaMusic = useGame((state) => state.nganyaMusic)
  const carVoice = useGame((state) => state.carVoice)
  const streetAudioEnabled = useGame((state) => state.streetAudioEnabled)
  const droneTourActive = useGame((state) => state.droneTourActive)
  const nearVehicle = useGame((state) => state.nearVehicle)
  const nearLift = useGame((state) => state.nearLift)
  const pin = useNav((state) => state.pin)
  const pinRoute = useNav((state) => state.route)
  const setRoute = useNav((state) => state.setRoute)
  const tourActive = useCityChallenge((state) => state.active)
  const tourNextStop = useCityChallenge((state) => state.nextStop)
  const tourGuidance = useCityChallenge((state) => state.guidance)
  const tourTarget = tourActive ? CITY_STOP_WORLD[tourNextStop] : undefined
  const map = useMemo(
    () => (zone ? getMapImage(zone.file, colourBlindMap) : null),
    [zone, colourBlindMap],
  )

  // The dropped pin's route, worked out the same way the landmark tour's is: a street tree rooted at
  // the destination, rebuilt only when the pin moves, read from whenever the player has moved.
  const pinPlanner = useMemo(() => {
    if (!pin || !zone || zone.id !== 'nairobi-cbd') return null
    const graph = buildRoadGraph(zone.file, (x, z) => zone.index.buildingAt(x, z))
    return createFootRoute(graph, pin)
  }, [pin, zone])
  useEffect(() => {
    if (!pin) {
      setRoute(null)
      return
    }
    const update = (): void => {
      const from = { x: runtime.player.x, z: runtime.player.z }
      const found = pinPlanner?.(from)
      setRoute(
        found
          ? { ...found, onStreets: true }
          : { points: [from, pin], onStreets: false, ...headingFor(from, pin) },
      )
    }
    update()
    const timer = window.setInterval(update, GUIDANCE_MS)
    return () => window.clearInterval(timer)
  }, [pin, pinPlanner, setRoute])

  const [sample, setSample] = useState<Sample | null>(null)
  const quality = useQuality()
  const reduceMotion = useGame((state) => state.settings.reduceMotion)

  const [helpOpen, setHelpOpen] = useState(false)
  /** The window, and the plan for it. Only read on resize: this is not per-frame work. */
  const [view, setView] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    ...safeInsets(),
  }))
  useEffect(() => {
    const measure = (): void =>
      setView({ width: window.innerWidth, height: window.innerHeight, ...safeInsets() })
    window.addEventListener('resize', measure)
    window.addEventListener('orientationchange', measure)
    measure()
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('orientationchange', measure)
    }
  }, [])
  const plan = useMemo(
    () =>
      planHud(view, {
        touch,
        driving: !!driving,
        largeHud,
        quality,
        reduceMotion,
        tools: TOOLBAR_IDS,
        riding: !!ride,
      }),
    [view, touch, driving, largeHud, quality, reduceMotion, ride],
  )
  const shown = (id: string): boolean => plan.boxes.some((box) => box.id === id)
  useEffect(() => {
    if (!zone) return
    const read = () => {
      const p = runtime.player
      const driven = runtime.driving >= 0
      const bearing = yawToBearingDeg(runtime.camera.yaw)
      setSample({
        street: zone.index.streetAt(p.x, p.z) ?? '',
        place: zone.index.placeAt(p.x, p.z) ?? zone.file.name,
        clock: formatClock(runtime.time),
        realTime: nairobiTime(new Date()),
        night: sunAngle(runtime.time) > Math.PI,
        speed: Math.round(p.speed * 3.6),
        bearing,
        position: formatLatLon(projection.toLatLon(p.x, p.z), 4),
        altitude: Math.round(BASE_ELEVATION_M + p.y),
        fps: Math.round(runtime.fps),
        // The cluster reads the driven vehicle, not the player: at the wheel `runtime.player` is the
        // same point, but only `runtime.vehicle` knows the heading of the bodywork.
        driven: driven
          ? {
              kind: runtime.vehicle.kind,
              speed: runtime.vehicle.speed,
              damage: crash.damage.get(runtime.driving),
            }
          : null,
        device: pickDevice({ touch: useGame.getState().touch, pad: input.usingPad() }),
        // The fare stores are read here rather than subscribed to, because this is the tick that
        // knows where the player is: the distance on the wallet line has to come from the same
        // instant as the coordinates the rest of the sample is reporting.
        fare: readFareLine(p.x, p.z),
      })
    }
    read()
    const timer = window.setInterval(read, SAMPLE_MS)
    return () => window.clearInterval(timer)
  }, [zone])

  if (!sample || !map) return null

  const hazeLabel = t(haze === 'clear' ? 'hazeClear' : haze === 'hazy' ? 'hazeHazy' : 'hazeDusty')
  const weatherLabel = t(
    weather === 'season'
      ? 'weatherSeason'
      : weather === 'long-rains'
        ? 'weatherLongRains'
        : weather === 'short-rains'
          ? 'weatherShortRains'
          : 'weatherOff',
  )

  const openHelp = (): void => setHelpOpen(true)

  return (
    <>
      <div className={`hud${showHud ? '' : ' hud--hidden'}${largeHud ? ' hud--large' : ''}`}>
        {shown('brand') && (
          <div
            className="hud__brand"
            style={place(
              plan.boxes.find((box) => box.id === 'brand'),
              plan.space,
            )}
          >
            <GameName />
          </div>
        )}

        <ToolScope.Provider
          value={{ tools: plan.tools, keys: plan.toolKeys, device: sample.device }}
        >
          <div
            className="toolbar"
            style={place(
              plan.boxes.find((box) => box.id === 'toolbar'),
              plan.space,
            )}
          >
            {/* The clock is refused on a phone and in a narrow window: the sky already says whether it
                is day, and `[` `]` are on the controls card for anyone with a keyboard. */}
            {plan.clock && (
              <div
                className="clock"
                title="Game time. [ and ] move the sun. Real Nairobi time is shown below."
              >
                <ClockStep hours={-1} label="Earlier">
                  <ChevronLeftIcon />
                </ClockStep>
                <span className="clock__icon">{sample.night ? <MoonIcon /> : <SunIcon />}</span>
                <span className="clock__label">Game</span>
                <span className="clock__time">{sample.clock}</span>
                <ClockStep hours={1} label="Later">
                  <ChevronRightIcon />
                </ClockStep>
              </div>
            )}
            <Tool id="haze" label={hazeLabel} onClick={cycleHaze} title={t('haze')} />
            <Tool
              id="weather"
              label={<RainIcon />}
              onClick={cycleWeather}
              title={`${t('weather')}: ${weatherLabel}`}
            />
            <Tool
              id="night"
              label={sample.night ? 'Day' : 'Night'}
              onClick={toggleNight}
              title="Toggle day and night"
            />
            <Tool id="teleport" label={t('teleport')} onClick={openTeleport} accent />
            <Tool
              id="voice"
              label={
                carVoice === 'OFF'
                  ? 'Voice off'
                  : carVoice === 'SUBARU_BOXER'
                    ? 'Boxer'
                    : 'Police V8'
              }
              onClick={cycleCarEngineVoice}
              title="Cycle Subaru / Police engine sound"
            />
            <Tool
              id="street"
              label={streetAudioEnabled ? 'Street audio on' : 'Street audio off'}
              onClick={toggleNairobiStreetAudio}
              title="Toggle Nairobi street ambience and conductor calls"
            />
            <Tool id="camera" label="Cam" onClick={toggleCamera} title="Camera" />
            <Tool
              id="nganya"
              label="Nganya"
              onClick={boardNganya}
              title="Board or leave a Nganya ride"
            />
            <Tool
              id="drone"
              label={droneTourActive ? 'Stop tour' : 'Drone'}
              onClick={toggleDroneTour}
              title="Optional Nairobi drone tour"
            />
            {ride && (
              <Tool
                id="music"
                label={nganyaMusic ? 'Bass' : 'Mute'}
                onClick={toggleNganyaMusic}
                title="Toggle Nganya bass"
              />
            )}
            <Tool id="help" label="Keys" onClick={openHelp} title={t('controls')} />
            <Tool id="gfx" label="GFX" onClick={cycleQuality} title={t('quality')} />
            <Tool
              id="fullscreen"
              label={<FullscreenIcon />}
              onClick={toggleFullscreen}
              title="Fullscreen"
            />
            <Tool id="pause" label={<PauseIcon />} onClick={pauseGame} title="Pause" />
          </div>
        </ToolScope.Provider>

        {shown('tour') && plan.tour !== 'none' && (
          <CityTourPanel
            mode={plan.tour}
            style={place(
              plan.boxes.find((entry) => entry.id === 'tour'),
              plan.space,
            )}
          />
        )}

        {!touch && !pointerLocked && !teleportOpen && !ride && (
          <div className="hud__click">{t('clickToPlay')}</div>
        )}

        {shown('radar') && (
          <div
            className="radar"
            style={place(
              plan.boxes.find((box) => box.id === 'radar'),
              plan.space,
              'bottom',
            )}
          >
            {shown('street') && (
              <div className="radar__where">
                <strong>{sample.street || sample.place}</strong>
                {sample.street && <span>{sample.place}</span>}
              </div>
            )}
            <Minimap
              map={map}
              size={plan.radarSize}
              target={tourTarget}
              route={tourGuidance?.points}
              pin={pin}
              pinRoute={pinRoute}
            />
          </div>
        )}

        {/* The offer to get in. On a phone the same thing is a button under the thumb
          (TouchControls), which is why the layout leaves the bottom middle clear. */}
        {shown('prompt') && (nearLift || (nearVehicle && !touch)) && !driving && !ride && (
          <div
            className={`hud__prompt${nearLift ? ' hud__prompt--lift' : ''}`}
            style={place(
              plan.boxes.find((entry) => entry.id === 'prompt'),
              plan.space,
            )}
          >
            <Cap
              prompt={promptFor(nearLift ? 'interact' : 'enterVehicle', sample.device)}
              word={word}
            />
            <span>
              {t(nearLift || (nearVehicle && isRidden(nearVehicle.kind)) ? 'ride' : 'drive')}
            </span>
            {nearLift ? (
              <strong>{t('kiccLift')}</strong>
            ) : (
              nearVehicle && <VehicleName vehicle={nearVehicle} />
            )}
            {nearLift && (
              <span className="hud__prompt-floor">
                {nearLift.destination === nearLift.floors ? `→ ${nearLift.floors}` : '→ G'}
              </span>
            )}
          </div>
        )}

        {shown('speed') && (
          <Cluster
            driving={driving}
            driven={sample.driven}
            style={place(clusterBox(plan), plan.space, 'bottom')}
            sample={sample}
            showVehicle={shown('vehicle')}
            showClock={shown('realtime')}
            showFacts={shown('facts')}
            showCredit={shown('credit')}
            showFare={shown('fare')}
            sweep={!reduceMotion && quality !== 'low'}
          />
        )}
        {helpOpen && (
          <ControlsCard
            detected={sample.device}
            driving={!!driving}
            onClose={() => setHelpOpen(false)}
          />
        )}
      </div>
    </>
  )
}

/**
 * The instrument stack as one box: the union of the rows that survived.
 *
 * The rows are separate panels to the layout — each can be refused on its own — but they are one
 * element on the screen, so the element goes where all of them together say the column reaches.
 */
function clusterBox(plan: HudPlan): Box | null {
  const rows = CLUSTER_ROWS.map((id) => plan.boxes.find((box) => box.id === id)).filter(
    (box): box is Box => !!box,
  )
  return union(rows)
}

/**
 * Put a panel where `ui/layout.ts` said it goes.
 *
 * The stylesheet anchors the corners too, so the inline box has to switch those anchors off —
 * otherwise both `left` and `right` apply and the panel stretches to the width the layout refused it.
 */
function place(
  box: Box | null | undefined,
  view: { width: number; height: number },
  anchor: 'top' | 'bottom' = 'top',
): CSSProperties | undefined {
  if (!box) return undefined
  return {
    position: 'absolute',
    left: Math.round(box.x),
    width: Math.round(box.width),
    // A panel anchored to the bottom keeps growing upwards, which is what a stacked readout does; the
    // box's own top edge is then a ceiling, not a floor. `maxHeight` keeps the promise either way.
    top: anchor === 'top' ? Math.round(box.y) : 'auto',
    bottom: anchor === 'top' ? 'auto' : Math.round(view.height - (box.y + box.height)),
    right: 'auto',
    height: 'auto',
    maxHeight: Math.round(box.height),
  }
}

/**
 * The instrument cluster: how fast, in which gear, how wrecked.
 *
 * Only three numbers, because only three are true. The boost bar and the wanted stars that a racing
 * HUD would put here are absent on purpose — `ui/dashboard.ts` returns null for both, and a gauge that
 * nothing in the world can move is decoration.
 *
 * `sweep` is the phone question. The HUD samples the world four times a second, which is fine for text
 * and makes a tacho needle step; so when the settings allow it, one animation-frame loop writes a
 * custom property on this element. It never calls `setState`: React stays out of the frame budget. On
 * low graphics, or with reduce-motion, the strip steps at 4 Hz instead — and the digits it prints are
 * the same either way, because both come from `vehicles/gearing.ts`.
 */
function Cluster({
  driving,
  driven,
  style,
  sample,
  showVehicle,
  showClock,
  showFacts,
  showCredit,
  showFare,
  sweep,
}: {
  driving: VehicleTag | null
  driven: Driven | null
  style?: CSSProperties
  sample: Sample
  /** The layout refused these, so they are not drawn. A stacked readout cannot be placed, only kept. */
  showVehicle: boolean
  showClock: boolean
  showFacts: boolean
  showCredit: boolean
  showFare: boolean
  sweep: boolean
}) {
  const t = useT()
  const wallet = useGame((state) => state.wallet)
  const language = useGame((state) => state.settings.language)
  const word = (key: StringKey): string => translate(language, key)
  const dial = useRef<HTMLDivElement>(null)
  const gauge = gaugesFor(driven ?? { kind: 'car', speed: sample.speed / 3.6, damage: undefined })
  useEffect(() => {
    if (!sweep || !driven) return
    let frame = 0
    const kind = driven.kind
    const tick = (): void => {
      frame = requestAnimationFrame(tick)
      const node = dial.current
      if (!node) return
      const speed = runtime.driving >= 0 ? runtime.vehicle.speed : 0
      node.style.setProperty('--revs', String(revsOf(kind, speed)))
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [sweep, driven])

  return (
    <div
      className={`cluster${driving ? ' cluster--driving' : ''}`}
      style={style}
      data-damage={warnsAt(gauge.damage) ? 'true' : undefined}
    >
      {showVehicle && driving && (
        <div className="cluster__vehicle">
          <VehicleName vehicle={driving} />
        </div>
      )}

      {showFare && <FareLine readout={sample.fare} shillings={wallet.shillings} />}

      <div className="cluster__speed" ref={dial} style={{ ['--revs' as string]: gauge.revs }}>
        <strong>{driven ? gauge.kmh : sample.speed}</strong>
        <span>{t('speed')}</span>
        {driven && (
          <em className="cluster__gear" title={`${word('gear')} · ${word('revs')}`}>
            {gauge.gear}
          </em>
        )}
      </div>

      {/* The clock is the one line the layout can refuse: it tells you the hour in a city you can see
          the sky over, and a phone has better uses for the room. */}
      {showClock && (
        <div className="cluster__real-time" title="Current real-world time in Nairobi">
          Nairobi <strong>{sample.realTime} EAT</strong>
        </div>
      )}

      {driven && gauge.damage !== null && (
        <div className="cluster__damage" role="status">
          <i style={{ width: `${Math.round(gauge.damage * 100)}%` }} />
          <span>{damageWords(gauge.damage)}</span>
        </div>
      )}

      {showFacts && (
        <dl className="cluster__facts">
          <div>
            <dt>Heading</dt>
            <dd>
              {compassPoint(sample.bearing)} {Math.round(sample.bearing)}°
            </dd>
          </div>
          <div>
            <dt>Altitude</dt>
            <dd>{sample.altitude.toLocaleString()} m</dd>
          </div>
          <div>
            <dt>Position</dt>
            <dd>{sample.position}</dd>
          </div>
        </dl>
      )}

      {showCredit && (
        <div className="cluster__credit">
          {import.meta.env.DEV && <span>{sample.fps} fps · </span>}
          {OSM_ATTRIBUTION}
        </div>
      )}
    </div>
  )
}

/**
 * "Matatu · Githurai 45", "Nganya Moto · City Square": what the vehicle is, what it is
 * called if it has a name and, if the map says, where it runs.
 */
function CityTourPanel({ mode, style }: { mode: 'panel' | 'strip'; style?: CSSProperties }) {
  const t = useT()
  const active = useCityChallenge((state) => state.active)
  const nextStop = useCityChallenge((state) => state.nextStop)
  const completedTours = useCityChallenge((state) => state.completedTours)
  const start = useCityChallenge((state) => state.start)
  const abandon = useCityChallenge((state) => state.abandon)
  const arrive = useCityChallenge((state) => state.arrive)
  const setGuidance = useCityChallenge((state) => state.setGuidance)
  const guidance = useCityChallenge((state) => state.guidance)
  const zone = useGame((state) => state.zone)
  const toast = useGame((state) => state.toast)
  const target = CITY_STOP_WORLD[nextStop]
  const routePlanner = useMemo(() => {
    if (!active || !zone || zone.id !== 'nairobi-cbd' || !target) return null
    const graph = buildRoadGraph(zone.file, (x, z) => zone.index.buildingAt(x, z))
    return createFootRoute(graph, target)
  }, [active, zone, target])

  useEffect(() => {
    if (!active || zone?.id !== 'nairobi-cbd') {
      setGuidance(null)
      return
    }
    const update = () => {
      const target = CITY_STOP_WORLD[nextStop]
      if (!target) return
      const { x, z } = runtime.player
      const nav: FootRoute = routePlanner?.({ x, z }) ?? {
        ...cityStopNavigation({ x, z }, target),
        points: [{ x, z }, target],
      }
      setGuidance(nav)
      if (nav.distance > STOP_RADIUS_METRES) return
      const finalStop = nextStop === CITY_STOP_WORLD.length - 1
      arrive()
      toast(finalStop ? t('cityTourComplete') : `${t('cityTourReached')}: ${target.name}`)
    }
    update()
    const timer = window.setInterval(update, 300)
    return () => window.clearInterval(timer)
  }, [active, nextStop, zone?.id, arrive, toast, t, routePlanner, setGuidance])
  const heading = guidance
    ? `${Math.round(guidance.distance)} m · ${compassPoint(guidance.bearing)} ${Math.round(guidance.bearing)}°`
    : t('cityTourFinding')

  return (
    <section
      className={`city-tour${mode === 'strip' ? ' city-tour--strip' : ''}`}
      style={style}
      aria-label={t('cityTour')}
    >
      <div className="city-tour__top">
        <div>
          <span className="city-tour__eyebrow">{t('cityTourEyebrow')}</span>
          <strong>{t('cityTour')}</strong>
        </div>
        <span className="city-tour__stamps" title={t('cityTourSaved')}>
          {completedTours}
        </span>
      </div>

      {/* The strip is the mission card reduced to the one thing worth covering a screen for: where to
          go, and how far. It is the same first line, and nothing in it wraps. */}
      {mode === 'strip' ? (
        <p className="city-tour__line">
          {active ? (
            <>
              <b>{target?.name}</b> · {heading}
            </>
          ) : (
            t('cityTourDescription')
          )}
        </p>
      ) : active ? (
        <>
          <p>
            {t('cityTourNext')} <b>{target?.name}</b>
          </p>
          <small>
            {heading}
            {' · '}
            {t('cityTourWithin')} {STOP_RADIUS_METRES} m · {nextStop + 1} of{' '}
            {CITY_STOP_WORLD.length}
          </small>
          <button type="button" onClick={abandon}>
            {t('cityTourEnd')}
          </button>
        </>
      ) : (
        <>
          <p>{t('cityTourDescription')}</p>
          <button type="button" onClick={start}>
            {t('cityTourStart')}
          </button>
        </>
      )}
    </section>
  )
}

/**
 * The wallet line: what the fares have paid, and where the next one wants you.
 *
 * Two lines in a 190-pixel column, which is why both are allowed to be cut off with an ellipsis
 * rather than wrapped: the pause menu and the map screen say the whole thing. The numbers come from
 * `ui/dashboard.ts`, the words from the binding-free string table, and the arrow is `compassPoint`,
 * the same eight-point abbreviation the heading readout above uses.
 */
function FareLine({ readout, shillings }: { readout: FareReadout; shillings: number }) {
  const t = useT()
  const wallet = walletText(shillings)
  const doing =
    readout.tone === 'idle'
      ? t('faresRing')
      : readout.doing === 'drop'
        ? `${t('faresDrop')} ${readout.place}`
        : readout.doing === 'pin'
          ? `${t('gpsTo')} ${readout.place}`
          : `${t('faresPickup')} ${readout.place}`
  return (
    <div
      className={`cluster__fare cluster__fare--${readout.tone}`}
      title={`${t('wallet')} · ${t('fares')}`}
    >
      <span className="cluster__wallet">
        <strong>KSh {wallet.kes}</strong>
        <em>
          {wallet.coins} {t('coins')}
        </em>
      </span>
      <span className="cluster__next">
        {doing}
        {readout.tone !== 'idle' && (
          <b>
            {' '}
            · {readout.metres.toLocaleString('en-KE')} m {compassPoint(readout.bearing)}
          </b>
        )}
      </span>
    </div>
  )
}

function VehicleName({ vehicle }: { vehicle: VehicleTag }) {
  const t = useT()
  return (
    <span className="vehicle-name">
      <strong>
        {t(vehicle.kind)}
        {vehicle.name && ` ${vehicle.name}`}
      </strong>
      {vehicle.label && <em>{vehicle.label}</em>}
    </span>
  )
}

/**
 * One toolbar control.
 *
 * It prints nothing about its own key: the cap comes from `promptFor`, which reads the binding tables,
 * so an Xbox player sees `LB` where a keyboard player sees `E`, and a phone player sees neither — the
 * button they are looking at already says what it does. If the layout has no room for this control it
 * is not rendered at all, which is `ui/layout.ts`'s decision, not this component's.
 */
function Tool({
  id,
  label,
  onClick,
  title,
  accent,
}: {
  id: string
  label: ReactNode
  onClick: () => void
  title?: string
  accent?: boolean
}) {
  const scope = useContext(ToolScope)
  if (!scope || !scope.tools.includes(id)) return null
  const action = TOOLBAR.find((tool) => tool.id === id)?.action
  const prompt = action ? promptFor(action, scope.device) : null
  const name = title ?? (typeof label === 'string' ? label : undefined)
  return (
    <button
      className={`tool${accent ? ' tool--accent' : ''}`}
      title={name}
      aria-label={name}
      // Keep keyboard focus on the game: a focused button would swallow the space bar.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.currentTarget.blur()
        onClick()
      }}
    >
      <span>{label}</span>
      {scope.keys && prompt && <kbd className="tool__key">{prompt.glyph}</kbd>}
    </button>
  )
}

function ClockStep({
  hours,
  label,
  children,
}: {
  hours: number
  label: string
  children: ReactNode
}) {
  return (
    <button
      className="clock__step"
      aria-label={label}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.currentTarget.blur()
        shiftTime(hours)
      }}
    >
      {children}
    </button>
  )
}
