import { useState } from 'react'
import { quitToMenu, resumeGame } from '../game/actions'
import { useFares } from '../gameplay/fareMissions'
import { input } from '../input/input'
import { runtime } from '../state/runtime'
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
  const toast = useGame((state) => state.toast)
  const faresOn = useFares((state) => state.on)
  const trips = useFares((state) => state.trips)
  const toggleFares = useFares((state) => state.toggle)
  const [help, setHelp] = useState(false)

  /**
   * The mission toggle, in the one menu every screen can reach.
   *
   * The HUD's wallet line is the panel the layout refuses first, so on a landscape phone there is no
   * button on the game screen at all. Rolling into a ring still works, and so does this.
   */
  const flipFares = (): void => {
    const started = toggleFares({ x: runtime.player.x, z: runtime.player.z })
    toast(started ? `${t('faresOn')} · ${t('faresRing')}` : t('faresStopped'))
  }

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
          <button className="button" onClick={flipFares}>
            {faresOn ? t('faresStop') : t('faresStart')}
            {trips > 0 && <small> · {trips}</small>}
          </button>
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
