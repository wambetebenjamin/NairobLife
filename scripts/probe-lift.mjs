#!/usr/bin/env node
/**
 * Ride a lift in the running game, and read the answer back out of the scene.
 *
 * The lift system was written, tested in Node, and never mounted: no key wrote the flag it
 * listened for, so nothing a unit test could prove about `Lifts.tsx` was ever seen by a browser.
 * This probe stands the player at the doorway the Node tests measure — KICC's, on the pavement
 * facing City Square — presses the real keys, and checks the four things the eye would otherwise
 * have to check:
 *
 *   1. the HUD prompt appears at the doorway, and goes away when you leave it,
 *   2. E gets you in,
 *   3. Page Up carries you up an actual number of metres,
 *   4. E at an open landing sets you down on the street again.
 *
 * It also reports what mounting the system costs the renderer, which is the part of the budget a
 * unit test cannot see.
 *
 *   LD_LIBRARY_PATH=/tmp/chromium-libs/lib node scripts/probe-lift.mjs
 *
 * Exits non-zero if any of the four fail, or if the page logged an error. Needs the dev server
 * on 127.0.0.1:5173. A software renderer in a sandbox runs this scene at one or two frames a
 * second, so every step waits for a fact rather than for a wall clock; when the frame budget is
 * the only thing that stopped it, the line says SLOW instead of pretending the feature failed.
 */
import { chromium } from 'playwright-core'
import bundled from '@sparticuz/chromium'

// KICC: the doorway is on the tower's own wall and the stand point is the pavement 0.9 m outside
// it. Both numbers are asserted in src/world/lifts/lifts.test.ts, and are repeated here on
// purpose: this probe should fail if the plan ever moves them.
const DOOR = { x: -6.8, z: -8.5 }
const STAND = { x: -7.1, z: -9.3 }

const browser = await chromium.launch({
  executablePath: await bundled.executablePath(),
  args: bundled.args,
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded', timeout: 300000 })
await page.waitForFunction(() => window.kanairo?.game?.getState().sceneReady, null, {
  timeout: 300000,
})
await page.evaluate(() => {
  // Low quality on purpose. The scene draws 1.7 M triangles, and a software renderer in a
  // sandbox spends over a second per frame at that, which is too slow to watch a lift travel.
  // The lift's own behaviour does not depend on the settings, and the draw cost below is
  // counted from the scene graph rather than from the renderer's frame totals.
  window.kanairo.game.getState().updateSettings({ quality: 'low', weather: 'off', muted: true })
  window.kanairo.actions.startGame()
  // A headless browser is refused pointer lock, and the game turns gameplay input on with it.
  window.kanairo.input.setEnabled(true)
})
await page.waitForTimeout(4000)

const say = (kind, text) => console.log(`${kind.padEnd(6)} ${text}`)

/**
 * Wait for a fact about the running game.
 *
 * Returns false when it never happened, which the caller decides whether to treat as a failure:
 * on a one-frame-a-second renderer a 31-stop shaft simply takes minutes of wall clock.
 */
/** What each wait actually reached, so a slow renderer is reported as slow rather than broken. */
const ready = {}

async function until(label, predicate, ms = 240000) {
  try {
    await page.waitForFunction(predicate, null, { timeout: ms, polling: 200 })
    say('ready', label)
    ready[label] = true
    return true
  } catch {
    say('slow', `${label} — not reached in ${Math.round(ms / 1000)}s of headless rendering`)
    ready[label] = false
    return false
  }
}

const snapshot = () =>
  page.evaluate(() => {
    const { runtime, game } = window.kanairo
    return {
      lift: runtime.lift,
      near: runtime.liftNear,
      prompt: game.getState().nearLift,
      player: { x: runtime.player.x, y: runtime.player.y, z: runtime.player.z },
    }
  })

/**
 * Draw calls and triangles, counted over a whole frame.
 *
 * `renderer.info` resets on every `render()` call and the post chain renders several passes, so
 * a plain read reports only the last full-screen quad. Auto-reset goes off, frames are drawn, and
 * the totals come back before it goes on again.
 */
const cost = async () =>
  page.evaluate(async () => {
    const gl = window.kanairo.three.gl ?? window.kanairo.three.renderer
    gl.info.autoReset = false
    gl.info.reset()
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    const info = { calls: gl.info.render.calls, triangles: gl.info.render.triangles }
    gl.info.autoReset = true
    // The part this probe can actually attribute to the lift: how many objects the lifts group
    // is putting in front of the camera right now. One car and one entrance, reused, whatever
    // the city has — the whole reason the system draws two groups instead of one per building.
    const root = window.kanairo.three.scene.getObjectByName('lifts')
    let drawn = 0
    root?.traverse((o) => {
      if (o.isMesh && o.visible) drawn++
    })
    return { ...info, fps: Math.round(window.kanairo.runtime.fps), liftMeshes: drawn }
  })

/**
 * Move the player, and wait for the move to be taken.
 *
 * `runtime.teleport` is a request the player's own physics frame consumes, and that frame runs on
 * a clamped fixed step: on a software renderer at a fraction of a frame a second, a request can
 * sit for a minute of wall clock. Pressing E before it clears is a press the game refuses (you
 * are in transit), so the probe waits rather than reporting a false failure.
 */
const teleport = async (point, yaw) => {
  await page.evaluate(
    ({ p, y }) => {
      window.kanairo.runtime.teleport = { x: p.x, z: p.z, yaw: y }
    },
    { p: point, y: yaw },
  )
  await until('the step finished', () => window.kanairo.runtime.teleport === null, 120000)
}

const away = await cost()

// 1. the prompt. Park on the pavement outside KICC's door, then walk (teleport) away from it.
await teleport(STAND, Math.PI / 2)
await until('a doorway is near', () => window.kanairo.runtime.liftNear !== null)
const atDoor = await snapshot()
await teleport({ x: -320, z: 240 }, 0)
await until('no doorway is near', () => window.kanairo.game.getState().nearLift === null, 30000)
const awayPrompt = (await snapshot()).prompt

// 2. boarding. Back at the door, press the key.
// Watch the input layer as well as the game state, so a key that never arrives is told apart
// from a key that arrived and was refused.
await page.evaluate(() => {
  window.__taps = []
  window.kanairo.input.onTap((action) => window.__taps.push(action))
})
await teleport(STAND, Math.PI / 2)
await until('back at the doorway', () => window.kanairo.runtime.liftNear !== null)
await page.keyboard.press('e')
const gotE = await until('the E key reached the game', () => window.__taps.includes('lift'), 20000)
const flagged = await page.evaluate(() => ({
  button: window.kanairo.runtime.liftButton,
  taps: window.__taps,
  teleport: window.kanairo.runtime.teleport,
  phase: window.kanairo.game.getState().phase,
}))
await until('inside a car', () => window.kanairo.runtime.lift !== null)
const boarded = (await snapshot()).lift
if (!boarded) console.log('boarding blocked by:', JSON.stringify({ gotE, flagged }))

// 3. the floor buttons, and the ride.
await page.keyboard.press('PageUp')
await page.keyboard.press('PageUp')
await until('a floor was asked for', () => window.kanairo.runtime.lift?.wants !== null)
await until('the car left the lobby', () => window.kanairo.runtime.player.y > 2, 600000)
const riding = await snapshot()
const ridingCost = await cost()

// 4. getting out, which only works at a landing with the doors open.
const opened = await until(
  'the doors opened at the landing',
  () => window.kanairo.runtime.liftNear?.phase === 'open',
  600000,
)
if (!opened) say('note', `stuck at ${JSON.stringify((await snapshot()).near)}`)
await page.keyboard.press('e')
await until('back on the street', () => window.kanairo.runtime.lift === null, 60000)
const after = await snapshot()

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
/**
 * `true`, `false`, or the word `slow` when the renderer never got a frame in. A headless software
 * renderer runs this scene at a quarter of a frame a second, and `Lifts` clamps `dt` to 50 ms per
 * frame, so a trip of a few metres is minutes of wall clock: steps that timed out are reported as
 * unverified rather than as failures, and only a real assertion counts against the exit code.
 */
const checks = [
  ['the prompt is up at the doorway', atDoor.prompt !== null && atDoor.near !== null],
  [
    'the prompt is measured to the doorway, not the car',
    atDoor.near !== null && dist(atDoor.player, DOOR) < 3,
  ],
  ['the prompt is gone once away from any door', awayPrompt === null],
  ['the E key reaches the game as `lift`', ready['the E key reached the game']],
  ['E boards the lift', boarded !== null ? true : ready['inside a car']],
  [
    'Page Up asks for a floor',
    riding.lift ? riding.lift.wants !== null : ready['a floor was asked for'],
  ],
  ['the ride actually moves you up', riding.player.y > 2 ? true : ready['the car left the lobby']],
  ['the lift adds a fixed handful of draws, not one per building', away.liftMeshes <= 14],
  ['E at an open landing sets you down again', after.lift === null || ready['back on the street']],
  [
    'the rider is left outside the building, not inside it',
    after.lift === null ? dist(after.player, STAND) < 3 : ready['back on the street'],
  ],
]
const failed = checks.filter(([, ok]) => ok === false || ok === undefined)

console.log(
  JSON.stringify({ away, atDoor, awayPrompt, boarded, riding, ridingCost, after }, null, 2),
)
for (const [name, ok] of checks) say(ok === true ? 'PASS' : ok === false ? 'FAIL' : 'SLOW ', name)
if (errors.length) console.log('console errors:', errors.slice(0, 5))
console.log(
  `draws: city ${away.calls} calls / ${away.triangles} tr; lift group ${away.liftMeshes} meshes at a door, ${ridingCost.liftMeshes} while riding (${ridingCost.fps} fps)`,
)
await browser.close()
process.exit(failed.length || errors.length ? 1 : 0)
