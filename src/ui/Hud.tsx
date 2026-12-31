/**
 * The in-game HUD: toolbar (top right), street name over the radar (bottom left), speed
 * and position (bottom right), key hints (bottom centre), and a prompt above them when
 * there is a vehicle within reach.
 *
 * The numbers come from state/runtime.ts, which changes every frame. Rather than
 * re-render React 60 times a second, the HUD samples it four times a second.
 *
 * TODO(hud): health, cash and a wanted level once there is gameplay that needs them.
 * TODO(sheng): street-level flavour text ("Uko tao", "Hapa ni Archives") on arrival.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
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
import { createFootRoute, type FootRoute } from '../game/footRoute'
import { buildRoadGraph } from '../vehicles/traffic/graph'
import {
  CITY_STOP_WORLD,
  STOP_RADIUS_METRES,
  cityStopNavigation,
  useCityChallenge,
} from '../game/cityChallenge'
import { runtime } from '../state/runtime'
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
import { useT } from './useT'

const projection = createProjection(WORLD_ORIGIN)
const SAMPLE_MS = 250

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
}

export function Hud() {
  const t = useT()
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
  const tourActive = useCityChallenge((state) => state.active)
  const tourNextStop = useCityChallenge((state) => state.nextStop)
  const tourGuidance = useCityChallenge((state) => state.guidance)
  const tourTarget = tourActive ? CITY_STOP_WORLD[tourNextStop] : undefined
  const map = useMemo(
    () => (zone ? getMapImage(zone.file, colourBlindMap) : null),
    [zone, colourBlindMap],
  )

  const [sample, setSample] = useState<Sample | null>(null)
  useEffect(() => {
    if (!zone) return
    const read = () => {
      const p = runtime.player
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

  return (
    <div className={`hud${showHud ? '' : ' hud--hidden'}${largeHud ? ' hud--large' : ''}`}>
      <div className="hud__brand">
        <GameName />
      </div>

      <div className="toolbar">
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
        <ToolButton label={hazeLabel} hotkey="L" onClick={cycleHaze} title={t('haze')} />
        <ToolButton
          label={<RainIcon />}
          hotkey="Y"
          onClick={cycleWeather}
          title={`${t('weather')}: ${weatherLabel}`}
        />
        <ToolButton label={sample.night ? 'Day' : 'Night'} hotkey="N" onClick={toggleNight} title="Toggle day and night" />
        <ToolButton label={t('teleport')} hotkey="T" onClick={openTeleport} accent />
        <ToolButton label={carVoice === 'OFF' ? 'Voice off' : carVoice === 'SUBARU_BOXER' ? 'Boxer' : 'Police V8'} hotkey="V" onClick={cycleCarEngineVoice} title="Cycle Subaru / Police engine sound" />
        <ToolButton label={streetAudioEnabled ? 'Street audio on' : 'Street audio off'} hotkey="X" onClick={toggleNairobiStreetAudio} title="Toggle Nairobi street ambience and conductor calls" />
        <ToolButton label="Cam" hotkey="B" onClick={toggleCamera} title="Camera" />
        <ToolButton label="Nganya" hotkey="G" onClick={boardNganya} title="Board or leave a Nganya ride" />
        <ToolButton label={droneTourActive ? 'Stop tour' : 'Drone'} hotkey="P" onClick={toggleDroneTour} title="Optional Nairobi drone tour" />
        {ride && <ToolButton label={nganyaMusic ? 'Bass' : 'Mute'} hotkey="M" onClick={toggleNganyaMusic} title="Toggle Nganya bass" />}
        <ToolButton label="GFX" hotkey="O" onClick={cycleQuality} title={t('quality')} />
        <ToolButton
          label={<FullscreenIcon />}
          hotkey="U"
          onClick={toggleFullscreen}
          title="Fullscreen"
        />
        <ToolButton label={<PauseIcon />} hotkey="Esc" onClick={pauseGame} title="Pause" />
      </div>

      <CityTourPanel />

      {!touch && !pointerLocked && !teleportOpen && !ride && (
        <div className="hud__click">{t('clickToPlay')}</div>
      )}

      <div className="radar">
        <div className="radar__where">
          <strong>{sample.street || sample.place}</strong>
          {sample.street && <span>{sample.place}</span>}
        </div>
        <Minimap
          map={map}
          size={touch ? 124 : 176}
          target={tourTarget}
          route={tourGuidance?.points}
        />
      </div>

      {/* On touch screens the same offer is a button under the thumb (TouchControls). */}
      {nearVehicle && !driving && !ride && !touch && (
        <div className="hud__prompt">
          <kbd>F</kbd>
          <span>{t(nearVehicle.kind === 'boda' ? 'ride' : 'drive')}</span>
          <VehicleName vehicle={nearVehicle} />
        </div>
      )}

      {/* The same offer the call station makes in 3D, where every other key hint already is. */}
      {nearLift && !driving && !ride && (
        <div className="hud__prompt hud__prompt--lift">
          <kbd>E</kbd>
          <span>{t('ride')}</span>
          <strong>{t('kiccLift')}</strong>
          <span className="hud__prompt-floor">
            {nearLift.destination === nearLift.floors ? `→ ${nearLift.floors}` : '→ G'}
          </span>
          <span>{t('liftFloors')}</span>
        </div>
      )}

      <div className={`cluster${driving ? ' cluster--driving' : ''}`}>
        {driving && (
          <div className="cluster__vehicle">
            <VehicleName vehicle={driving} />
          </div>
        )}
        <div className="cluster__speed">
          <strong>{sample.speed}</strong>
          <span>{t('speed')}</span>
        </div>
        <div className="cluster__real-time" title="Current real-world time in Nairobi">
          Nairobi <strong>{sample.realTime} EAT</strong>
        </div>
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
        <div className="cluster__credit">
          {import.meta.env.DEV && <span>{sample.fps} fps · </span>}
          {OSM_ATTRIBUTION}
        </div>
      </div>
    </div>
  )
}

/**
 * "Matatu · Githurai 45", "Nganya Moto · City Square": what the vehicle is, what it is
 * called if it has a name and, if the map says, where it runs.
 */
function CityTourPanel() {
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
  return (
    <section className="city-tour" aria-label={t('cityTour')}>
      <div className="city-tour__top">
        <div>
          <span className="city-tour__eyebrow">{t('cityTourEyebrow')}</span>
          <strong>{t('cityTour')}</strong>
        </div>
        <span className="city-tour__stamps" title={t('cityTourSaved')}>
          {completedTours}
        </span>
      </div>
      {active ? (
        <>
          <p>
            {t('cityTourNext')} <b>{target?.name}</b>
          </p>
          <small>
            {guidance
              ? `${Math.round(guidance.distance)} m · ${compassPoint(guidance.bearing)} ${Math.round(guidance.bearing)}°`
              : t('cityTourFinding')}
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

function ToolButton({
  label,
  hotkey,
  onClick,
  title,
  accent,
}: {
  label: ReactNode
  hotkey: string
  onClick: () => void
  title?: string
  accent?: boolean
}) {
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
      <kbd>{hotkey}</kbd>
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
