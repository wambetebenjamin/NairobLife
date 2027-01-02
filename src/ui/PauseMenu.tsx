import { useState } from 'react'
import { quitToMenu, resumeGame } from '../game/actions'
import { input } from '../input/input'
import { useGame } from '../state/gameStore'
import { ControlsCard } from './ControlsCard'
import { pickDevice } from '../input/prompts'
import { useT } from './useT'

export function PauseMenu() {
  const t = useT()
  const openSettings = useGame((state) => state.setSettingsOpen)
  const openTeleport = useGame((state) => state.setTeleportOpen)
  const ride = useGame((state) => state.ride)
  const driving = useGame((state) => state.driving)
  const touch = useGame((state) => state.touch)
  const [help, setHelp] = useState(false)

  return (
    <div className="overlay">
      <div className="panel panel--pause" role="dialog" aria-modal="true" aria-label={t('paused')}>
        <h2 className="panel__title">{t('paused')}</h2>
        <div className="panel__buttons">
          <button className="button button--primary" onClick={resumeGame} autoFocus>
            {t('resume')}
          </button>
          {!ride && (
            <button className="button" onClick={() => openTeleport(true)}>
              {t('teleport')}
            </button>
          )}
          <button className="button" onClick={() => openSettings(true)}>
            {t('settings')}
          </button>
          {/* The card the binding tables generate, so it cannot go stale. Reachable from here as well
              as from the toolbar, because on a small screen the toolbar loses buttons first. */}
          <button className="button" onClick={() => setHelp(true)}>
            {t('controls')}
          </button>
          <button className="button button--quiet" onClick={quitToMenu}>
            {t('backToMenu')}
          </button>
        </div>
      </div>
      {help && (
        <ControlsCard
          detected={pickDevice({ touch, pad: input.usingPad() })}
          driving={!!driving}
          onClose={() => setHelp(false)}
        />
      )}
    </div>
  )
}
