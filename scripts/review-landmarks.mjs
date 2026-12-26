// Design review: put a free camera in front of each modelled landmark and shoot it.
//
// The standing rig (capture-environment.mjs) shoots four fixed street angles; this one shoots
// each building on its own axis, from the elevation its reference sheet documents. It exists
// because the first modelling pass shipped models that passed every unit test and were still
// wrong when you looked at them — this is the looking part. Requires the dev server:
//
//   npm run dev -- --host 0.0.0.0 --port 5173 &
//   node scripts/review-landmarks.mjs [--output docs/environment/screenshots/review] [--only archives-front]
import fs from 'node:fs/promises'
import { chromium } from 'playwright-core'
import bundled from '@sparticuz/chromium'

const shots = [
  { id: 'kencom-front', at: [218.2, -286.7], dir: [-0.445, -0.896], stand: 78, eye: 7, aim: 22 },
  { id: 'kencom-corner', at: [218.2, -286.7], dir: [0.445, 0.896], stand: 74, eye: 6, aim: 22 },
  { id: 'archives-front', at: [311.4, -407.8], dir: [0.883, -0.469], stand: 52, eye: 3.2, aim: 7 },
  { id: 'archives-rear', at: [311.4, -407.8], dir: [-0.883, 0.469], stand: 52, eye: 3.2, aim: 7 },
  { id: 'hilton-front', at: [136.0, -353.3], dir: [0.431, 0.902], stand: 86, eye: 10, aim: 34 },
  { id: 'teleposta-front', at: [-424.5, -269.9], dir: [0.999, 0.042], stand: 110, eye: 16, aim: 62 },
  { id: 'icea-front', at: [-225.7, -496.0], dir: [-0.432, -0.902], stand: 96, eye: 12, aim: 30 },
  { id: 'anniversary-front', at: [-742.5, -757.7], dir: [0.428, 0.904], stand: 104, eye: 12, aim: 42 },
]

// SwiftShader keeps a huge frame queue after a few renders in one page, exactly like the
// standing rig, so each shot gets its own browser.
if (!process.env.SHOT) {
  const { spawnSync } = await import('node:child_process')
  const wanted = process.argv.includes('--only') ? shots.filter((entry) => entry.id === process.argv[process.argv.indexOf('--only') + 1]) : shots
  for (const shot of wanted) {
    const r = spawnSync(process.execPath, [process.argv[1], '--shot', shot.id, '--output', out], { stdio: 'inherit', env: process.env, timeout: 240000 })
    if (r.status !== 0) process.exit(r.status ?? 1)
  }
  process.exit(0)
}
const only = shots.filter((entry) => entry.id === process.env.SHOT)

const out = process.argv.includes('--output')
  ? process.argv[process.argv.indexOf('--output') + 1]
  : 'docs/environment/screenshots/review'
await fs.mkdir(out, { recursive: true })
const browser = await chromium.launch({ executablePath: await bundled.executablePath(), args: bundled.args, headless: true })
const page = await browser.newPage({ viewport: { width: 900, height: 560 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', String(e)))
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.kanairo?.game?.getState().sceneReady, null, { timeout: 120000 })
await page.evaluate(() => {
  window.kanairo.game.getState().updateSettings({ quality: 'high', haze: 'clear', weather: 'off', muted: true, showHud: false })
  window.kanairo.runtime.time = 12
  window.kanairo.actions.startGame()
})
await page.waitForTimeout(3000)
for (const shot of only) {
  const data = await page.evaluate((s) => {
    const { gl, scene, camera } = window.kanairo.three
    const [x, z] = s.at
    const len = Math.hypot(s.dir[0], s.dir[1])
    const dx = s.dir[0] / len
    const dz = s.dir[1] / len
    camera.position.set(x + dx * s.stand, s.eye, z + dz * s.stand)
    camera.fov = 50
    camera.updateProjectionMatrix()
    camera.lookAt(x, s.aim, z)
    gl.render(scene, camera)
    return gl.domElement.toDataURL('image/png').split(',')[1]
  }, shot)
  await fs.writeFile(`${out}/${shot.id}.png`, Buffer.from(data, 'base64'))
  console.log(shot.id, 'ok')
}
await browser.close()
