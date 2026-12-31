#!/usr/bin/env node
/**
 * Measure the imported hero car on a slope, in the running game.
 *
 * The bug this was written for was invisible on flat ground: the hero car's facing half-turn used to
 * sit on the mount's yaw, which inverted its pitch under `YXZ`. Parked, both formulations put the nose
 * at exactly zero. This drives the real scene graph — the same `Group` three draws, with the same pose
 * the fleet writes each frame — and reads the nose back out of the world matrix, so the claim in
 * docs/ARCHITECTURE.md is something a browser produced rather than something I argued.
 *
 *   node scripts/probe-hero-pitch.mjs
 *
 * Exits non-zero if the nose does not follow the slope.
 */
import { chromium } from 'playwright-core'
import bundled from '@sparticuz/chromium'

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
  window.kanairo.game.getState().updateSettings({ quality: 'high', weather: 'off', muted: true })
  window.kanairo.actions.startGame()
})
await page.waitForTimeout(4000)

const report = await page.evaluate(async () => {
  const { scene } = window.kanairo.three
  const mount = scene.getObjectByName('cc0-featured-car')
  const visual = scene.getObjectByName('cc0-featured-car-visual')
  if (!mount || !visual) return { missing: [!mount, !visual] }
  const fleet = window.kanairo.fleet
  // The hero car is the first of its kind: same vehicle the view excludes from the instanced path.
  const car = fleet.vehicles.find((v) => v.kind === 'car')
  const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  // `kanairo.three` is the react-three-fiber state: gl, scene, camera. No THREE namespace, so the
  // nose is read straight out of the world matrix — the third column is local +Z in world space.
  const noseOf = (object) => {
    const e = object.matrixWorld.elements
    const length = Math.hypot(e[8], e[9], e[10])
    return { x: e[8] / length, y: e[9] / length, z: e[10] / length }
  }
  const read = async (pitch) => {
    car.state.pitch = pitch
    car.previous.pitch = pitch
    car.state.yaw = 0
    car.previous.yaw = 0
    await frames()
    const nose = noseOf(visual)
    return {
      pitch,
      noseY: nose.y,
      mountScale: mount.scale.toArray(),
      visualScale: visual.scale.toArray(),
      // The asset convention lives on the visual group, not on the mount.
      visualYaw: visual.rotation.y,
      mountYaw: mount.rotation.y,
    }
  }
  const rows = []
  for (const pitch of [0, 0.2, -0.2]) rows.push(await read(pitch))
  await read(0)
  return { rows, kind: car.kind, id: car.id }
})

console.log(JSON.stringify(report, null, 2))
if (errors.length) console.log('page errors:', errors.slice(0, 4))
const rows = report.rows ?? []
const up = rows.find((r) => r.pitch === 0.2)
const down = rows.find((r) => r.pitch === -0.2)
const ok =
  rows.length === 3 &&
  up.noseY > 0.19 &&
  down.noseY < -0.19 &&
  rows.every((r) => r.mountScale.join() === '1,1,1' && r.visualScale.join() === '1,1,1') &&
  Math.abs(up.visualYaw - Math.PI) < 1e-6 &&
  Math.abs(up.mountYaw) < 1e-6 &&
  errors.length === 0
console.log(ok ? 'PASS: the hero car follows the slope, and nothing carries scale' : 'FAIL')
// A picture is optional here: this probe is about a sign, and the headless compositor sometimes
// refuses to hand back a canvas it has just been asked to redraw at an unusual pose.
try {
  await page.screenshot({ path: '/tmp/hero-slope.png', timeout: 15000 })
} catch (error) {
  console.log('screenshot skipped:', String(error).split('\n')[0])
}
await browser.close()
process.exit(ok ? 0 : 1)
