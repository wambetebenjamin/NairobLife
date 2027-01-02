/**
 * The controls card, which is the reason the binding tables exist.
 *
 * `config/controls.ts` was written so that "the HUD reads it to print the controls help, so the two
 * can never disagree" — but no card was ever rendered, so the tables only fed the toolbar caps, and
 * the one row that did reach a player (the drone tour's `P`) was wrong. This is that card.
 *
 * It shows one device at a time, because a list of every control on every device is a manual, and a
 * player holding a controller wants the button on their thumb. The tab that opens is the one the game
 * worked out from what they have actually pressed (`ui/prompts.ts`), and they can look at the others.
 */
import { useState } from 'react'
import { translate, type StringKey } from '../config/strings'
import { CloseIcon } from './icons'
import { Caps } from './Caps'
import { helpRows, type PromptDevice } from '../input/prompts'
import { useT } from './useT'
import { useGame } from '../state/gameStore'

const DEVICES: readonly { id: PromptDevice; label: string; note: string }[] = [
  {
    id: 'keyboard',
    label: 'Keyboard',
    note: 'Physical key codes, so WASD works on an AZERTY board too.',
  },
  { id: 'pad', label: 'Controller', note: 'Standard layout: the names an Xbox pad prints.' },
  { id: 'touch', label: 'Phone', note: 'Buttons on the glass, where your thumb already is.' },
]

export function ControlsCard({
  detected,
  driving,
  onClose,
}: {
  detected: PromptDevice
  driving: boolean
  onClose: () => void
}) {
  const t = useT()
  const language = useGame((state) => state.settings.language)
  const [device, setDevice] = useState<PromptDevice>(detected)
  const word = (key: StringKey): string => translate(language, key)
  const rows = helpRows(device, driving)
  const note = DEVICES.find((entry) => entry.id === device)?.note ?? ''
  const reachable = rows.filter((row) => !row.unavailable).length

  return (
    <div className="overlay overlay--top" onClick={onClose}>
      <div
        className="panel panel--controls"
        role="dialog"
        aria-modal="true"
        aria-label={t('controls')}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="panel__header">
          <h2 className="panel__title">{t('controls')}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </header>

        <div className="controls-card__tabs" role="tablist">
          {DEVICES.map((entry) => (
            <button
              key={entry.id}
              role="tab"
              aria-selected={device === entry.id}
              className={device === entry.id ? 'is-on' : ''}
              onClick={() => setDevice(entry.id)}
            >
              {entry.label}
              {entry.id === detected && <small>detected</small>}
            </button>
          ))}
        </div>

        <p className="controls-card__note">{note}</p>

        <dl className="controls-card__rows">
          {rows.map((row) => (
            <div key={row.label} className={row.unavailable ? 'is-missing' : undefined}>
              <dt>{row.label}</dt>
              <dd>
                <Caps prompts={row.prompts} word={word} />
              </dd>
            </div>
          ))}
        </dl>

        {device === 'pad' && reachable < rows.length && (
          <p className="controls-card__gap">
            {rows.length - reachable} of these have no button yet: the game reads them from the
            keyboard only.
          </p>
        )}
      </div>
    </div>
  )
}
