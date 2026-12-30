/**
 * Unified Nairobi game entry point.
 *
 * The supplied monolithic example is truncated part-way through JSX, so its scene body
 * cannot safely replace the working renderer. This component is the sole application
 * root and composes the existing game systems (world, player, KICC lift, vehicles, HUD)
 * exactly once, rather than mounting a second overlapping demo scene.
 */
import { Component, useEffect, type ReactNode } from 'react'
import { GameCanvas } from './GameCanvas'
import { loadWorld } from './game/loadWorld'
import { useGame } from './state/gameStore'
import { UI } from './ui/UI'

export function NairobiGTAGame() {
  const zone = useGame((state) => state.zone)

  useEffect(() => {
    void loadWorld()
  }, [])

  return (
    <div className="app" data-game="nairobi-gta">
      <CrashGuard>{zone && <GameCanvas zone={zone} />}</CrashGuard>
      <UI />
    </div>
  )
}

/** Keep the load/error boundary around the one unified game scene. */
class CrashGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error(error)
    useGame.getState().setLoadError(error instanceof Error ? error.message : 'The 3D view stopped working.')
  }
}
