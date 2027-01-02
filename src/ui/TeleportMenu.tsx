/**
 * Teleport: pick a landmark from the list, from the map, or click your own destination.
 *
 * The map is the baked street picture from `ui/mapImage.ts`, so a click on it can be turned back
 * into game metres exactly — and from there into a GPS pin that the radar and the HUD both start
 * guiding to. The route line to that pin is not computed here: `ui/Hud.tsx` works it out from the
 * street graph, because it has to keep working it out while the player moves.
 *
 * TODO(map): street search, so a typed name can become a pin rather than a landmark.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { LANDMARKS, type Landmark } from '../config/landmarks'
import { WORLD_ORIGIN, ZONES } from '../config/zones'
import { compassPoint, createProjection } from '../core/geo'
import { beginRide, closeTeleport, teleportTo } from '../game/actions'
import {
  GPS_COLOUR,
  PIN_NAME,
  insideMappedArea,
  mapPointToWorld,
  useNav,
} from '../gameplay/navigation'
import { buildRideNetwork, planRide } from '../vehicles/ride/routes'
import type { LoadedZone } from '../world/zone/loadZone'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { CloseIcon, NorthIcon } from './icons'
import { getMapImage } from './mapImage'
import { useT } from './useT'
import type { ScenicKind } from './ScenicPreview'

const ScenicPreview = lazy(() =>
  import('./ScenicPreview').then((module) => ({ default: module.ScenicPreview })),
)

const projection = createProjection(WORLD_ORIGIN)
const GROUPS: Landmark['group'][] = ['Downtown', 'Parks & campus', 'Up high']

export function TeleportMenu() {
  const t = useT()
  const zone = useGame((state) => state.zone)
  const colourBlindMap = useGame((state) => state.settings.colourBlindMap)
  const map = useMemo(
    () => (zone ? getMapImage(zone.file, colourBlindMap) : null),
    [zone, colourBlindMap],
  )
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [offMap, setOffMap] = useState(false)
  const pin = useNav((state) => state.pin)
  const navRoute = useNav((state) => state.route)
  const dropPin = useNav((state) => state.drop)
  const clearPin = useNav((state) => state.clear)
  const [scenic, setScenic] = useState<ScenicKind | null>(null)
  const scenicLauncher = useRef<HTMLButtonElement | null>(null)
  const closeScenic = () => {
    setScenic(null)
    requestAnimationFrame(() => scenicLauncher.current?.focus())
  }

  // Copy the pre-rendered map into this dialog's canvas.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !map) return
    const size = 720
    canvas.width = size
    canvas.height = Math.round((size * map.height) / map.width)
    canvas.getContext('2d')?.drawImage(map.canvas, 0, 0, canvas.width, canvas.height)
  }, [map])

  if (!zone || !map) return null

  /** World position as a percentage across the map picture. */
  const place = (x: number, z: number) => ({
    left: `${((x - map.originX) / map.width) * 100}%`,
    top: `${((z - map.originZ) / map.height) * 100}%`,
  })
  const here = place(runtime.player.x, runtime.player.z)
  const there = pin ? place(pin.x, pin.z) : null

  /**
   * A click on the map is a destination, not a teleport: the player keeps driving.
   *
   * The landmark pins are children of the same box, so anything that is already a button wins and
   * the click is left alone — otherwise choosing "Uhuru Park" from the map would also drop a pin
   * three metres away, and the two lines would fight on the radar.
   */
  const pinFromClick = (event: MouseEvent<HTMLDivElement>): void => {
    if ((event.target as HTMLElement).closest('button, .atlas__gps')) return
    const box = event.currentTarget.getBoundingClientRect()
    if (!box.width || !box.height) return
    const point = mapPointToWorld(
      map,
      (event.clientX - box.left) / box.width,
      (event.clientY - box.top) / box.height,
    )
    if (!insideMappedArea(map, point)) {
      setOffMap(true)
      return
    }
    setOffMap(false)
    const name =
      zone.index.placeAt(point.x, point.z) ?? zone.index.streetAt(point.x, point.z) ?? PIN_NAME
    dropPin({ ...point, name })
  }
  const planned = ZONES.filter((def) => def.status !== 'live')
  const normalizedSearch = search.trim().toLocaleLowerCase()
  const visibleLandmarks = LANDMARKS.filter(
    (landmark) =>
      landmark.zone === zone.id &&
      (!normalizedSearch ||
        `${landmark.name} ${landmark.blurb} ${landmark.group}`
          .toLocaleLowerCase()
          .includes(normalizedSearch)),
  )

  return (
    <div className="overlay overlay--top" onClick={closeTeleport}>
      <div
        className="panel panel--teleport"
        role="dialog"
        aria-modal="true"
        aria-label={t('teleportTitle')}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="panel__header">
          <h2 className="panel__title">{t('teleportTitle')}</h2>
          <button className="icon-button" onClick={closeTeleport} aria-label="Close">
            <CloseIcon />
          </button>
        </header>

        <div className="teleport">
          <div className="teleport__list">
            <label className="destination-search">
              <span>Search CBD destinations</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Try KICC, park, museum…"
                aria-label="Search mapped destinations"
              />
            </label>
            {normalizedSearch && visibleLandmarks.length === 0 && (
              <p className="destination-note" role="status">
                No mapped destination matches “{search}”. Try another name or landmark type.
              </p>
            )}
            <RidePlanner zone={zone} />
            <section className="ride-planner">
              <h3>Scenic previews</h3>
              <p>Explore fictional 3D previews while the wider city is being built.</p>
              <button
                className="button scenic-launch"
                onClick={(e) => {
                  scenicLauncher.current = e.currentTarget
                  setScenic('park')
                }}
              >
                Nairobi National Park preview
              </button>
              <button
                className="button scenic-launch"
                onClick={(e) => {
                  scenicLauncher.current = e.currentTarget
                  setScenic('sgr')
                }}
              >
                SGR train preview
              </button>
            </section>
            <section>
              <h3>Requested destinations · planned</h3>
              <p className="destination-note">Outside the playable CBD map. Not yet visitable.</p>
              {[
                'State House Nairobi',
                'Nyayo National Stadium',
                'Talanta Sports City Stadium',
                'Kasarani Stadium',
                'Sarit Centre',
                'Westgate',
                'Two Rivers Mall',
                'Garden City Mall',
                'Yaya Centre',
                'The Hub Karen',
                'Village Market',
              ].map((name) => (
                <div className="place place--soon" key={name}>
                  <strong>{name}</strong>
                  <span>Planned</span>
                </div>
              ))}
            </section>
            {GROUPS.filter((group) =>
              visibleLandmarks.some((landmark) => landmark.group === group),
            ).map((group) => (
              <section key={group}>
                <h3>{group}</h3>
                {visibleLandmarks
                  .filter((landmark) => landmark.group === group)
                  .map((landmark) => (
                    <button
                      key={landmark.id}
                      className={`place${hovered === landmark.id ? ' is-hot' : ''}`}
                      onClick={() => teleportTo(landmark)}
                      onMouseEnter={() => setHovered(landmark.id)}
                      onMouseLeave={() => setHovered(null)}
                    >
                      <strong>{landmark.name}</strong>
                      <span>{landmark.blurb}</span>
                    </button>
                  ))}
              </section>
            ))}
            <section>
              <h3>More of Nairobi</h3>
              {planned.map((def) => (
                <div key={def.id} className="place place--soon">
                  <strong>{def.name}</strong>
                  <span>{t('comingSoon')}</span>
                </div>
              ))}
            </section>
          </div>

          <div className="teleport__map">
            <div className="atlas atlas--clickable" onClick={pinFromClick} title={t('gpsHint')}>
              <canvas ref={canvasRef} />

              {/* The player's own route, drawn in map metres: 7 units of a 2,000-unit map is a line
                  that stays the same thickness in the world as the picture scales to the dialog. */}
              {(navRoute?.points.length ?? 0) > 1 && (
                <svg
                  className="atlas__gps"
                  viewBox={`0 0 ${map.width} ${map.height}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <polyline
                    points={(navRoute?.points ?? [])
                      .map((point) => `${point.x - map.originX},${point.z - map.originZ}`)
                      .join(' ')}
                    fill="none"
                    stroke={GPS_COLOUR}
                    strokeWidth={7}
                    strokeOpacity={0.9}
                    strokeDasharray="16 11"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pin && (
                    <g>
                      <circle
                        cx={pin.x - map.originX}
                        cy={pin.z - map.originZ}
                        r={26}
                        fill={GPS_COLOUR}
                        fillOpacity={0.16}
                      />
                      <circle
                        cx={pin.x - map.originX}
                        cy={pin.z - map.originZ}
                        r={9}
                        fill={GPS_COLOUR}
                        stroke="#04121a"
                        strokeWidth={3}
                      />
                    </g>
                  )}
                </svg>
              )}

              {pin && there && (
                <div className="atlas__gps-chip" style={there}>
                  <strong>{pin.name}</strong>
                  {navRoute && (
                    <span>
                      {Math.round(navRoute.distance).toLocaleString('en-KE')} m ·{' '}
                      {compassPoint(navRoute.bearing)}
                      {!navRoute.onStreets && ` · ${t('gpsLost')}`}
                    </span>
                  )}
                  <button type="button" onClick={clearPin}>
                    {t('gpsClear')}
                  </button>
                </div>
              )}
              {visibleLandmarks.map((landmark) => {
                const [x, z] = projection.toWorld(landmark.spawn.lat, landmark.spawn.lon)
                return (
                  <button
                    key={landmark.id}
                    className={`pin${hovered === landmark.id ? ' is-hot' : ''}`}
                    style={place(x, z)}
                    title={landmark.name}
                    aria-label={landmark.name}
                    onClick={() => teleportTo(landmark)}
                    onMouseEnter={() => setHovered(landmark.id)}
                    onMouseLeave={() => setHovered(null)}
                  />
                )
              })}
              <div className="pin pin--here" style={here} title="You are here" />
              <span className="atlas__north">
                N <NorthIcon />
              </span>
              <p className="atlas__hint" role="status">
                {offMap ? t('gpsOffMap') : t('gpsHint')}
              </p>
            </div>
          </div>
        </div>
        {scenic && (
          <Suspense fallback={null}>
            <ScenicPreview kind={scenic} onClose={closeScenic} onChange={setScenic} />
          </Suspense>
        )}
      </div>
    </div>
  )
}

/** Choose any two mapped stages. The route is simulated, not an official service. */
function RidePlanner({ zone }: { zone: LoadedZone }) {
  const network = useMemo(() => buildRideNetwork(zone.file), [zone])
  const driving = useGame((state) => state.driving)
  const [fromId, setFromId] = useState(
    () =>
      [...network.stops].sort(
        (a, b) =>
          Math.hypot(a.x - runtime.player.x, a.z - runtime.player.z) -
          Math.hypot(b.x - runtime.player.x, b.z - runtime.player.z),
      )[0]?.id ?? '',
  )
  const [toId, setToId] = useState(
    () =>
      network.stops.find((s) => s.id !== fromId && s.name === 'Koja')?.id ??
      network.stops.find((s) => s.id !== fromId)?.id ??
      '',
  )
  const from = network.stops.find((s) => s.id === fromId)
  const to = network.stops.find((s) => s.id === toId)
  const route = useMemo(
    () => (from && to ? planRide(network.graph, from, to) : null),
    [network, from, to],
  )
  if (network.stops.length < 2) return null
  return (
    <section className="ride-planner">
      <h3>Matatu city ride</h3>
      <p>
        A fictional shuttle between mapped stages. The view starts at your chosen departure stage;
        this is not an official route.
      </p>
      <label>
        From{' '}
        <select
          aria-label="Departure stage"
          value={fromId}
          onChange={(e) => setFromId(e.target.value)}
        >
          {network.stops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        To{' '}
        <select
          aria-label="Destination stage"
          value={toId}
          onChange={(e) => setToId(e.target.value)}
        >
          {network.stops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {driving ? (
        <p>Get out of your vehicle before boarding.</p>
      ) : !route ? (
        <p>No directed street route between these stages. Choose another.</p>
      ) : (
        <p>{(route.length / 1000).toFixed(1)} km of mapped streets · scenic fast travel</p>
      )}
      <button
        className="button button--primary ride-planner__go"
        disabled={!route || !!driving}
        onClick={() => route && beginRide(route)}
      >
        Take the matatu
      </button>
    </section>
  )
}
