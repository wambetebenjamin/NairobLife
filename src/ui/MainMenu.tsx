/**
 * The main menu, drawn over the live city (the camera circles KICC behind it).
 */
import { useMemo } from 'react'
import { OSM_ATTRIBUTION } from '../world/zone/format'
import { startGame } from '../game/actions'
import { useGame } from '../state/gameStore'
import { CITY_STOP_WORLD, useCityChallenge } from '../game/cityChallenge'
import { GameName } from './GameName'
import { useT } from './useT'

export function MainMenu() {
  const t = useT()
  const openSettings = useGame((state) => state.setSettingsOpen)
  const updateSettings = useGame((state) => state.updateSettings)
  const selectedCar = useGame((state) => state.settings.playerCarModel)
  const zone = useGame((state) => state.zone)
  const tourActive = useCityChallenge((state) => state.active)
  const nextStop = useCityChallenge((state) => state.nextStop)
  const completedTours = useCityChallenge((state) => state.completedTours)
  const nextTourStop = CITY_STOP_WORLD[nextStop]
  const stats = useMemo(() => {
    if (!zone) return ''
    const streets = new Set(zone.file.roads.map((road) => road.n).filter(Boolean)).size
    return `${zone.file.buildings.length.toLocaleString()} buildings · ${streets} named streets`
  }, [zone])

  return (
    <div className="menu">
      <div className="menu__column">
        <p className="menu__eyebrow">NAIROBI · KENYA</p>
        <div className="flag" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <h1 className="wordmark">
          <GameName />
        </h1>
        <p className="menu__tagline">{t('tagline')}</p>

        <label className="menu__garage">
          <span>Choose your car</span>
          <select
            value={selectedCar}
            onChange={(event) => updateSettings({ playerCarModel: event.target.value as typeof selectedCar })}
            aria-label="Choose your car"
          >
            <option value="player_hypercar">Hypercar GT</option>
            <option value="customizable_hypercar">Hypercar RS</option>
            <option value="bugatti">Bugatti Mistral</option>
          </select>
        </label>

        <button className="menu__start" onClick={startGame} autoFocus>
          <span>{tourActive ? t('resumeTour') : t('play')}</span>
          <small>
            {tourActive ? `${t('tourContinueAt')} ${nextTourStop?.name}` : t('playHint')}
          </small>
        </button>

        <div className="menu__links">
          <button className="link" onClick={() => openSettings(true)}>
            {t('settings')}
          </button>
        </div>
        {completedTours > 0 && (
          <p className="menu__progress" aria-label={`${completedTours} ${t('tourStamps')}`}>
            {completedTours} {t('tourStamps')}
          </p>
        )}

        <footer className="menu__footer">
          <p>Nairobi CBD. {stats}</p>
          <p>
            Map data{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              {OSM_ATTRIBUTION}
            </a>
          </p>
        </footer>
      </div>
    </div>
  )
}
