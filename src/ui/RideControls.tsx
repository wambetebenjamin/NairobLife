import { finishRide, toggleNganyaMusic } from '../game/actions'
import { useGame } from '../state/gameStore'

export function RideControls() {
  const ride = useGame((state) => state.ride)
  const music = useGame((state) => state.nganyaMusic)
  if (!ride) return null
  return (
    <div className="ride-controls" aria-label="Matatu ride controls">
      <strong>
        Matatu ride: {ride.from} → {ride.to}
      </strong>
      <span>Nganya passenger · looking through the side window</span>
      <div>
        <button onClick={toggleNganyaMusic}>{music ? 'Mute bass (M)' : 'Play Nganya bass (M)'}</button>
        <button onClick={() => finishRide(true)}>Skip to destination</button>
        <button onClick={() => finishRide(false)}>Cancel ride</button>
      </div>
    </div>
  )
}
