/**
 * The React half of the cinematic pass: build the chain from `chain.ts`, own the composer, and take
 * over the frame.
 *
 * Mounting this component hands rendering to the composer for the whole app — which is the point, and
 * also the reason it is gated: it is mounted only when there is headroom to pay for it, and
 * `frameRenderer` hands the picture back to a plain `gl.render()` the moment it unmounts.
 */
import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { HalfFloatType, Vector2 } from 'three'
import {
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing'
import { expose } from '../../state/debugHandle'
import { useGame } from '../../state/gameStore'
import type { Quality } from '../../state/gameStore'
import { buildEffects, resolveChain } from './chain'
import { setFrameDrawer } from './frameRenderer'

export function PostFX({ level }: { level: Exclude<Quality, 'auto' | 'low'> }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const chain = typeof window === 'undefined' ? 'full' : resolveChain(window.location.search)

  // The composer, and the names of the effects inside it. Returned together on purpose: asking for
  // the names separately would mean building a second chain, and a `ToneMappingEffect` allocates a
  // luminance pass and a 256³ LUT whether or not anyone renders with it.
  const { composer, names } = useMemo(() => {
    const c = new EffectComposer(gl, {
      // Half-float: bloom needs the values above 1.0 that the sun and the lit windows produce, and
      // a byte target would clip them away before the pass could see them.
      frameBufferType: HalfFloatType,
      // Multisampling is decided when the render target is created, so a settings change cannot
      // retrofit it: the composer is rebuilt when the quality level moves.
      //
      // It is *never* zero while this component is mounted, including on medium. Once the scene is
      // being drawn into the composer's own target, the canvas's built-in antialiasing is out of the
      // picture entirely — it only applies to a surface that is drawn to directly. Measured with
      // multisampling off, a single frame edge differed from the old renderer by 206 out of 255, which
      // is the staircase of an aliased silhouette against the sky. Two samples costs little and buys
      // the same smoothness the game already had.
      multisampling: level === 'high' ? 4 : 2,
    })
    // Unlike three's own EffectComposer, this one draws nothing by itself: passes are all you give
    // it. Without this first pass the chain processes an empty buffer, and the canvas — which is
    // transparent — shows the page behind it. That is a white screenshot and not one error message,
    // which is how it survived a full round of "tuning".
    c.addPass(new RenderPass(scene, camera))
    // Built rather than filtered out afterwards: a `ToneMappingEffect` allocates a luminance pass and
    // a 256³ 3D LUT whether or not it is used, and constructing the real chain only to discard it is
    // what took this sandbox to 3.9 GB the first time the diagnostic mode was tried.
    const groups =
      chain === 'linear'
        ? [[new ToneMappingEffect({ mode: ToneMappingMode.LINEAR })]]
        : buildEffects(level)
    const names: string[] = []
    groups.forEach((group, index) => {
      const pass = new EffectPass(camera, ...group)
      // Only the last pass encodes, and only the last pass reaches the screen. An HDR buffer stays
      // linear by design — postprocessing marks a byte-sized buffer as sRGB and gets the conversion
      // for free, which is exactly the asymmetry that makes this easy to get wrong. Encoding twice is
      // the milk bath this file already paid for once; encoding zero times is the dark version of the
      // same mistake.
      pass.encodeOutput = index === groups.length - 1
      c.addPass(pass)
      names.push(...group.map((e) => e.constructor.name))
    })
    return { composer: c, names }
  }, [gl, scene, camera, level, chain])

  // The composer is sized in *device* pixels. react-three-fiber's `size` is CSS pixels, and on a
  // 1.75 dpr display that would render the whole chain at 58% scale and stretch it over the canvas.
  useEffect(() => {
    const buffer = gl.getDrawingBufferSize(new Vector2())
    composer.setSize(buffer.x, buffer.y)
  }, [composer, gl])

  // Everything that needs a picture of this game — the review renderer, the environment capture
  // tool, a future replay exporter — asks `frameRenderer` to draw one, so that it gets the graded
  // frame instead of a raw `gl.render()` that quietly skips the chain and then reports that the
  // chain does nothing.
  useEffect(() => {
    setFrameDrawer(() => composer.render(0))
    expose('postfx', { level, chain, effects: names })
    return () => {
      setFrameDrawer(null)
      expose('postfx', undefined)
    }
  }, [composer, level, chain, names])

  // Pausing switches the canvas to react-three-fiber's demand loop. Ask for one more frame across
  // that switch, so the still picture the player looks at is a composed one; the demand loop then
  // sleeps until something invalidates it again, which is the whole point of pausing.
  const invalidate = useThree((s) => s.invalidate)
  const paused = useGame((s) => s.phase === 'paused')
  useEffect(() => {
    if (paused) invalidate()
  }, [paused, invalidate])

  useEffect(() => () => composer.dispose(), [composer])

  // A positive priority hands rendering over from react-three-fiber, which is the point: the composer
  // draws the scene and applies the chain in one call, and the demand-mode loop that runs while the
  // game is paused goes through the same door.
  useFrame((_, delta) => composer.render(delta), 1)

  return null
}
