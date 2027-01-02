/**
 * The fare rings, standing in the CBD whether or not the player is working.
 *
 * Six spots the city already knows — KICC, Kencom, the Railway Station, Uhuru Park, Archives,
 * Globe Roundabout — each with a green ring on the tarmac and a beam of light over it, so the job
 * is visible from the next junction and from the map at the same time. Roll into one and a fare
 * starts without anybody having to open a menu; that is the whole of the tutorial.
 *
 * The rules are not here. `gameplay/fareMissions.ts` decides what a leg is worth and when it is
 * finished; this file only asks the world where the player is, draws the answer, and puts the
 * shillings in the wallet when a delivery lands.
 */
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { AdditiveBlending, DoubleSide, type Mesh } from 'three'
import { translate, type StringKey } from '../config/strings'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import {
  DELIVERY_SPEED_MPS,
  DROP_ZONE_RADIUS_M,
  FARE_SPOTS,
  PICKUP_RING_RADIUS_M,
  boardFare,
  fareModeOf,
  insideRing,
  legOf,
  useFares,
  type FareSpot,
} from '../gameplay/fareMissions'

/** How often to ask whether the player has arrived. Six times a second is enough for a ring. */
const CHECK_SECONDS = 0.16

/** Where a ring sits: just clear of the tarmac, so it never fights the road shader for z. */
const RING_HEIGHT = 0.07
/** How tall the column of light over a ring is. Tall enough to see over a bus. */
const BEAM_HEIGHT = 26

const COLOUR = '#19e07f'
const COLOUR_IDLE = '#127a49'
const COLOUR_DROP = '#ffc93c'

export function FareMissions() {
  const progress = useFares()
  const leg = legOf(progress)

  const clock = useRef(0)
  useFrame((_, delta) => {
    clock.current += delta
    if (clock.current < CHECK_SECONDS) return
    clock.current = 0

    const game = useGame.getState()
    // A guided matatu ride and a drone tour both move the player without the player: neither is
    // driving a fare, and arriving somewhere by teleport should not pay out.
    if (game.phase !== 'playing' || runtime.ride || runtime.flight) return

    const fares = useFares.getState()
    const current = legOf(fares)
    const p = runtime.player
    const mode = fareModeOf(game.driving?.kind ?? null)
    const word = (key: StringKey) => translate(game.settings.language, key)

    if (fares.stage === 'pickup') {
      // Any ring will do, which is the difference between a job and a marker on the ground.
      const entered = FARE_SPOTS.find((spot) => insideRing(p, spot, PICKUP_RING_RADIUS_M))
      if (!entered) return
      const boarded = legOf(boardFare(fares, entered.id))
      fares.board(entered.id)
      game.toast(
        `${word('faresAboard')} · ${word('faresDrop')} ${boarded.drop.name} · ${Math.round(
          boarded.distance,
        )} m`,
      )
      return
    }

    if (!insideRing(p, current.drop, DROP_ZONE_RADIUS_M)) return
    // Still rolling is not delivered: the handbrake is part of the job.
    if (p.speed > DELIVERY_SPEED_MPS) return
    const outcome = fares.deliver(mode)
    if (!outcome) return
    game.pay(outcome.payout)
    // The payout first, then where the queue has already sent them: the next ring is lit by the
    // time the toast has been read, so the line is a heading rather than an instruction.
    const next = legOf(outcome.progress)
    game.toast(
      `${word('faresPaid')} +KSh ${outcome.payout} · ${next.pickup.name} → ${next.drop.name}`,
    )
  })

  // While a fare is being worked the queue's own ring is the bright one — that is the guidance. The
  // others stay lit enough to read as rings, because any of them can start the next job. Once
  // somebody is aboard, the beacon takes the attention and every green ring steps back, so a yellow
  // column and a green one are never competing for the same corner of the map.
  const waiting = !progress.on || progress.stage === 'aboard'
  const targetId = progress.on && progress.stage === 'pickup' ? leg.pickup.id : null
  return (
    <group name="fare-rings">
      {FARE_SPOTS.map((spot) => {
        const lit = spot.id === targetId
        return (
          <Ring
            key={spot.id}
            spot={spot}
            radius={PICKUP_RING_RADIUS_M}
            colour={lit ? COLOUR : COLOUR_IDLE}
            bright={lit}
            invite={waiting}
          />
        )
      })}
      {progress.stage === 'aboard' && (
        <Ring spot={leg.drop} radius={DROP_ZONE_RADIUS_M} colour={COLOUR_DROP} bright invite />
      )}
    </group>
  )
}

/**
 * One ring of light on the ground with a beam over it.
 *
 * Both halves are unlit and `toneMapped: false` on purpose: a fare marker has to read as a marker
 * at midnight and in full sun, and the grade is exactly what changes between those two. The beam
 * writes no depth, so it never hides the street behind it.
 */
function Ring({
  spot,
  radius,
  colour,
  bright,
  invite,
}: {
  spot: FareSpot
  radius: number
  colour: string
  /** The fare in progress: the ring the player is meant to be driving to. */
  bright: boolean
  /** Worth looking at, but no fare depends on it yet. */
  invite: boolean
}) {
  const ring = useRef<Mesh>(null)
  useFrame(({ clock }) => {
    const mesh = ring.current
    if (!mesh) return
    const gain = bright ? 0.035 : invite ? 0.024 : 0.012
    const rate = bright ? 3 : invite ? 2.2 : 1.4
    const pulse = 1 + gain * Math.sin(clock.elapsedTime * rate)
    mesh.scale.setScalar(pulse)
  })
  return (
    <group position={[spot.x, 0, spot.z]}>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={RING_HEIGHT}>
        <ringGeometry args={[radius - 1.1, radius, 64]} />
        <meshBasicMaterial
          color={colour}
          transparent
          opacity={bright ? 0.95 : invite ? 0.7 : 0.34}
          side={DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={RING_HEIGHT - 0.01}>
        <circleGeometry args={[radius - 1.1, 48]} />
        <meshBasicMaterial
          color={colour}
          transparent
          opacity={bright ? 0.1 : invite ? 0.07 : 0.03}
          side={DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh position-y={BEAM_HEIGHT / 2}>
        <cylinderGeometry args={[radius * 0.55, radius * 0.8, BEAM_HEIGHT, 28, 1, true]} />
        <meshBasicMaterial
          color={colour}
          transparent
          opacity={bright ? 0.07 : invite ? 0.05 : 0.02}
          side={DoubleSide}
          depthWrite={false}
          blending={AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}
