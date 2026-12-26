/**
 * The 3D view: one <Canvas> holding the physics world, the city, the player and the sky.
 *
 * Frame order matters and is set with useFrame priorities (lower runs first):
 *   -50  physics steps and places bodies        (<Physics updatePriority>)
 *   -45  how far between two steps this frame is (world/physics/StepClock.tsx)
 *   -30  vehicles are drawn where they now are  (vehicles/Vehicles.tsx)
 *   -20  player reads its new position          (player/Player.tsx)
 *   -10  camera follows the player or vehicle   (player/CameraRig.tsx)
 *     0  everything else (sky, lights, the character's pose)
 * Keeping every priority at zero or below leaves React Three Fiber in charge of the
 * final render call.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import { NeutralToneMapping } from 'three'
import { CAMERA, PLAYER, START_LANDMARK } from './config/game'
import { getLandmark } from './config/landmarks'
import { translate } from './config/strings'
import { attachGame, finishRide } from './game/actions'
import { CameraRig } from './player/CameraRig'
import { Player } from './player/Player'
import { resolveLandmark } from './player/teleport'
import { expose } from './state/debugHandle'
import { useGame, useQuality, type Quality } from './state/gameStore'
import { postfxDisabled } from './world/render/chain'
import { PostFX } from './world/render/PostFX'
import { drawFrame } from './world/render/frameRenderer'
import { runtime, type TeleportRequest } from './state/runtime'
import { Vehicles } from './vehicles/Vehicles'
import { Traffic } from './vehicles/traffic/Traffic'
import { Ride } from './vehicles/ride/Ride'
import { planFleet } from './vehicles/placement'
import { BOUNDARY_INSET } from './world/Boundary'
import { World } from './world/World'
import { Environment } from './world/environment/Environment'
import { StepClock } from './world/physics/StepClock'
import { GamepadPump } from './input/gamepadPump'
import { CitySound } from './game/CitySound'
import { Pedestrians } from './world/pedestrians/Pedestrians'
import { StreetFurniture } from './world/furniture/StreetFurniture'
import type { LoadedZone } from './world/zone/loadZone'

/** Upper limit on device pixel ratio: the single biggest lever on GPU cost. */
const MAX_DPR: Record<Exclude<Quality, 'auto'>, number> = { high: 1.75, medium: 1.25, low: 1 }

const PHYSICS_STEP = 1 / 60

/** Where a new game starts if the start landmark is ever missing: just south of KICC. */
const FALLBACK_START: TeleportRequest = { x: 0, z: 60, yaw: 0, onTop: false }

/** Auto quality: two measuring windows in a row below this frame rate lower the graphics. */
const SLOW_FPS = 30
const FPS_WINDOW_SECONDS = 2

export function GameCanvas({ zone }: { zone: LoadedZone }) {
  const quality = useQuality()
  const paused = useGame((state) => state.phase === 'paused')
  // Antialiasing can only be chosen when the WebGL context is created.
  const antialias = useRef(quality !== 'low').current
  // Where a new game starts: the player appears here, with a vehicle of each kind in view.
  const start = useMemo(() => {
    const landmark = getLandmark(START_LANDMARK)
    return landmark ? resolveLandmark(landmark, zone) : FALLBACK_START
  }, [zone])
  const placements = useMemo(
    () =>
      planFleet(zone.file, zone.index, {
        start,
        trees: zone.geometry.trees,
        edgeInset: BOUNDARY_INSET,
      }),
    [zone, start],
  )
  return (
    <Canvas
      className="game-canvas"
      shadows="percentage"
      dpr={Math.min(window.devicePixelRatio || 1, MAX_DPR[quality])}
      // A paused game is a still picture: stop rendering and let the laptop fan rest.
      frameloop={paused ? 'demand' : 'always'}
      gl={{ antialias, powerPreference: 'high-performance', toneMapping: NeutralToneMapping }}
      camera={{ fov: CAMERA.fov, near: CAMERA.near, far: CAMERA.far, position: [-520, 150, 210] }}
    >
      <Bindings />
      <Environment />
      <Suspense fallback={null}>
        <Physics
          timeStep={PHYSICS_STEP}
          interpolate
          updatePriority={-50}
          paused={paused}
          gravity={[0, -PLAYER.gravity, 0]}
        >
          <StepClock />
          {/* Polls a controller before anything reads input; runs at -60, ahead of physics. */}
          <GamepadPump />
          <World zone={zone} />
          <StreetFurniture zone={zone} />
          <Pedestrians zone={zone} start={start} />
          <Vehicles placements={placements} />
          <Traffic zone={zone} start={start} />
          <Player start={start} />
          <CameraRig />
          <CitySound zone={zone} />
          <Ride onArrival={() => finishRide(true)} />
          <ReadySignal />
        </Physics>
      </Suspense>
      <FrameRateWatch />
      {/* The cinematic pass takes rendering over from react-three-fiber, so it is only mounted
          when there is headroom to pay for it: on low the canvas draws straight to screen, exactly
          as it did before, and the frame-rate watchdog can still step the game down into that. */}
      {quality !== 'low' && !postfxDisabled() && <PostFX level={quality} />}
    </Canvas>
  )
}

/** Hooks the page's keyboard and mouse up to the game once the canvas element exists. */
function Bindings() {
  const canvas = useThree((state) => state.gl.domElement)
  const get = useThree((state) => state.get)
  useEffect(() => attachGame(canvas), [canvas])
  useEffect(() => expose('three', get()), [get])
  // One canonical way to draw a single frame, for the capture tools. It asks the post chain first:
  // a tool that called `gl.render(scene, camera)` itself would photograph the world without bloom
  // or grade, and then report that bloom and grade do nothing.
  useEffect(() => {
    expose('frame', () => {
      if (drawFrame()) return
      const { gl, scene, camera } = get()
      gl.render(scene, camera)
    })
  }, [get])
  return null
}

/**
 * Tells the UI when the city is actually on screen: physics is up, shaders are compiled
 * and a few frames have been drawn. Only then does the loading screen lift.
 */
function ReadySignal() {
  const frames = useRef(0)
  useFrame(() => {
    if (frames.current < 0) return
    if (++frames.current >= 4) {
      frames.current = -1
      useGame.getState().setSceneReady()
    }
  })
  return null
}

/**
 * Measures the frame rate. On "auto" quality, a sustained low frame rate steps the
 * quality down one level and says so. It never steps back up, so it cannot flip-flop.
 */
function FrameRateWatch() {
  const stats = useRef({ frames: 0, seconds: 0, slowSpells: 0 }).current
  useFrame((_, delta) => {
    const game = useGame.getState()
    if (game.phase !== 'playing') {
      stats.frames = stats.seconds = stats.slowSpells = 0
      return
    }
    stats.frames++
    stats.seconds += delta
    if (stats.seconds < FPS_WINDOW_SECONDS) return
    const fps = stats.frames / stats.seconds
    runtime.fps = fps
    stats.frames = stats.seconds = 0
    stats.slowSpells = fps < SLOW_FPS ? stats.slowSpells + 1 : 0
    if (stats.slowSpells >= 2 && game.settings.quality === 'auto' && game.autoQuality !== 'low') {
      stats.slowSpells = 0
      game.setAutoQuality(game.autoQuality === 'high' ? 'medium' : 'low')
      game.toast(translate(game.settings.language, 'qualityLowered'))
    }
  })
  return null
}
