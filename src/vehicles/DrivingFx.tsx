/**
 * For the vehicle being driven: its own engine note, crash sounds, windscreen cracks, smoke and fire.
 *
 * The note is a gearbox simulation in its own right, and it reads `vehicles/gearing.ts` rather than
 * repeating the arithmetic: what the player hears and what the cluster prints are the same number.
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { Group, Mesh, MeshBasicMaterial } from 'three'
import { audio, audioOutput } from '../audio/ambience'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { gearPhase, revsOfPhase } from './gearing'
import { crash } from './drivingState'

/**
 * Base pitch (Hz), extra pitch at full revs, tone, and how uneven the firing is.
 *
 * The model name is what the sound used to be chosen from, because the uploaded files are the only
 * ones with names — but a vehicle drawn from `models/vehicleModels.ts` has no model name at all, and
 * used to fall through to the generic car voice sitting on a motorbike. So the kind is checked first:
 * the two-wheelers are described by what they are, and the rest by the file they wear.
 */
function profile(model: string, kind: string): [number, number, OscillatorType, number] {
  // A litre-class four idles at 3,400 rpm and screams to 14,000: high, even, and quick to climb.
  if (kind === 'superbike') return [104, 300, 'sawtooth', 0.12]
  if (kind === 'boda') return [80, 220, 'square', 0.2]
  if (/wrx|outback|forester/.test(model)) return [48, 130, 'sawtooth', 0.55] // Subaru boxer burble
  if (/lc|prado|hilux/.test(model)) return [34, 75, 'square', 0.25] // Land Cruiser class: deep
  if (/bugatti|orange|purple|gold/.test(model)) return [70, 260, 'sawtooth', 0.15]
  if (/bike/.test(model)) return [80, 220, 'square', 0.2]
  if (/matatu|nganya|white/.test(model)) return [28, 60, 'square', 0.35]
  return [45, 120, 'triangle', 0.2]
}

function thump(context: AudioContext, out: AudioNode, strength: number) {
  const buffer = context.createBuffer(1, context.sampleRate * 0.6, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    const t = i / context.sampleRate
    const glass = strength > 0.5 && t > 0.05 && Math.random() < 0.02 ? Math.random() * 2 - 1 : 0
    data[i] =
      (Math.random() * 2 - 1) * Math.exp(-t * 14) +
      glass * Math.exp(-t * 5) +
      Math.sin(t * 380) * Math.exp(-t * 18)
  }
  const source = context.createBufferSource()
  const gain = context.createGain()
  source.buffer = buffer
  gain.gain.value = Math.min(0.9, 0.25 + strength)
  source.connect(gain).connect(out)
  source.start()
}

/** A cracked windscreen, drawn over the view. */
function crackOverlay() {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 100 100')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;opacity:0'
  for (const [cx, cy] of [
    [22, 18],
    [81, 30],
    [64, 76],
  ] as const) {
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2
      const line = document.createElementNS(ns, 'polyline')
      const reach = 8 + ((i * 7) % 11)
      line.setAttribute(
        'points',
        `${cx},${cy} ${cx + Math.cos(a + 0.15) * reach * 0.5},${cy + Math.sin(a + 0.15) * reach * 0.5} ${cx + Math.cos(a) * reach},${cy + Math.sin(a) * reach}`,
      )
      line.setAttribute('fill', 'none')
      line.setAttribute('stroke', 'rgba(235,245,255,0.8)')
      line.setAttribute('stroke-width', '0.18')
      svg.appendChild(line)
    }
  }
  return svg
}

export function DrivingFx() {
  const group = useRef<Group>(null)
  const state = useRef<{
    engine?: { main: OscillatorNode; lump: OscillatorNode; depth: GainNode; gain: GainNode }
    cracks?: SVGSVGElement
    last: number
  }>({ last: 10 })

  useEffect(() => {
    const s = state.current
    s.cracks = crackOverlay()
    document.body.appendChild(s.cracks)
    return () => {
      s.cracks?.remove()
      s.engine?.main.stop()
      s.engine?.lump.stop()
      s.engine = undefined
    }
  }, [])

  useFrame(({ clock }) => {
    const s = state.current
    const id = runtime.driving
    const v = runtime.vehicle
    const on = id >= 0 && useGame.getState().phase === 'playing'
    let damage = crash.damage.get(id) ?? 0
    const sound = audioOutput()

    if (on && v.impactAgo < s.last && v.impact > 3) {
      damage = Math.min(1, damage + (v.impact - 3) / 45)
      crash.damage.set(id, damage)
      if (sound && !audio.muted) thump(sound.context, sound.out, v.impact / 25)
    }
    s.last = v.impactAgo

    if (sound) {
      const { context, out } = sound
      if (!s.engine) {
        const main = context.createOscillator(),
          lump = context.createOscillator()
        const depth = context.createGain(),
          gain = context.createGain(),
          filter = context.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = 700
        gain.gain.value = 0
        lump.connect(depth).connect(gain.gain)
        main.connect(filter).connect(gain).connect(out)
        main.start()
        lump.start()
        s.engine = { main, lump, depth, gain }
      }
      const [base, rise, tone, uneven] = profile(crash.model, v.kind)
      // The gear the note is in, and how far through it: per kind, because the four-cylinder matatu and
      // the little boda do not rev the same way, and a boda whose note runs out at a car's speed sounds
      // wrong long before it looks wrong.
      const gears = gearPhase(v.kind, v.speed)
      const revs = revsOfPhase(gears)
      const pitch = base + rise * revs
      const level = on && !audio.muted ? 0.09 + revs * 0.08 : 0
      const now = context.currentTime
      s.engine.main.type = tone
      s.engine.main.frequency.setTargetAtTime(pitch, now, 0.06)
      s.engine.lump.frequency.setTargetAtTime(pitch / 4, now, 0.06)
      s.engine.gain.gain.setTargetAtTime(level, now, 0.08)
      s.engine.depth.gain.setTargetAtTime(level * uneven, now, 0.08)
    }

    if (s.cracks) s.cracks.style.opacity = on && damage > 0.25 ? String(Math.min(1, damage)) : '0'

    // Smoke from the bonnet when badly hit, flames when nearly wrecked.
    const g = group.current
    if (!g) return
    g.visible = on && damage > 0.45
    if (!g.visible) return
    g.position.set(v.x - Math.sin(v.yaw) * 1.8, v.y + 1.2, v.z - Math.cos(v.yaw) * 1.8)
    g.children.forEach((child, i) => {
      const puff = child as Mesh
      const fire = i < 6
      puff.visible = !fire || damage > 0.8
      const t = (clock.elapsedTime * (fire ? 1.6 : 0.6) + i / 6) % 1
      puff.position.set(Math.sin(i * 2.4) * 0.35, t * (fire ? 1 : 3), Math.cos(i * 1.7) * 0.35)
      puff.scale.setScalar(fire ? 0.35 * (1 - t) + 0.05 : 0.2 + t * 0.8)
      ;(puff.material as MeshBasicMaterial).opacity = (1 - t) * (fire ? 0.9 : 0.5)
    })
  })

  return (
    <group ref={group} visible={false}>
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={i}>
          <icosahedronGeometry args={[1, 0]} />
          <meshBasicMaterial
            color={i < 6 ? (i % 2 ? '#ffb020' : '#ff4a10') : '#4a4a4a'}
            transparent
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  )
}
