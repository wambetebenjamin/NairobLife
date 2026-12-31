#!/usr/bin/env node
/** Capture repeatable in-game environment angles. Run with Vite running and Playwright available. */
import fs from 'node:fs/promises'
import path from 'node:path'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const base = option('--url', 'http://127.0.0.1:5173')
const output = path.resolve(option('--output', 'docs/environment/screenshots/before'))
const width = Number(option('--width', '960'))
const height = Number(option('--height', '540'))
const selected = option('--angle', '')
const angles = [
  { id: 'kicc', file: '01-kicc-harambee', title: 'KICC / Harambee Avenue' },
  {
    id: 'kencom',
    file: '02-kencom-stage',
    title: 'Kencom Stage',
    captureCamera: { yaw: 2.25, pitch: -0.08, distance: 8 },
  },
  {
    id: 'uhuru-park',
    file: '03-uhuru-park-skyline',
    title: 'Uhuru Park skyline',
    captureCamera: { pitch: -0.08, distance: 8 },
  },
  {
    id: 'archives',
    file: '04-moi-avenue-archives',
    title: 'Moi Avenue / Archives',
    captureCamera: { yaw: 1.65, pitch: -0.04, distance: 8 },
  },
]

// A fresh browser per angle avoids Chromium/SwiftShader retaining a huge frame queue
// after a teleport. The parent still produces one consolidated manifest.
if (!selected) {
  const { spawnSync } = await import('node:child_process')
  for (const angle of angles) {
    const result = spawnSync(process.execPath, [process.argv[1], ...args, '--angle', angle.id], {
      stdio: 'inherit',
      env: process.env,
      timeout: 240000,
    })
    if (result.status !== 0) process.exit(result.status ?? 1)
  }
  process.exit(0)
}

let chromium
try {
  ;({ chromium } = await import('playwright-core'))
} catch {
  console.error(
    'Install Playwright with: npm install --no-save playwright-core @sparticuz/chromium',
  )
  process.exit(1)
}
let executablePath = process.env.CHROMIUM_EXECUTABLE
let launchArgs = [
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
]
if (!executablePath) {
  try {
    const mod = await import('@sparticuz/chromium')
    const bundled = mod.default ?? mod
    executablePath = await bundled.executablePath()
    launchArgs = bundled.args
  } catch {
    // Playwright's standard browser installation is also supported.
  }
}
await fs.mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath, args: launchArgs, headless: true })
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text())
})
await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.kanairo?.game?.getState().sceneReady, null, {
  timeout: 120000,
})
await page.evaluate(() => {
  window.kanairo.game
    .getState()
    .updateSettings({ quality: 'high', haze: 'clear', weather: 'off', muted: true, showHud: false })
  window.kanairo.runtime.time = 12
  window.kanairo.actions.startGame()
})
await page.waitForTimeout(2400)
const manifest = {
  capturedAt: new Date().toISOString(),
  base,
  width,
  height,
  time: 12,
  settings: { quality: 'high', haze: 'clear', weather: 'off', muted: true, showHud: false },
  angles: [],
}
for (const angle of angles.filter((entry) => entry.id === selected)) {
  console.log(`teleport ${angle.id}`)
  const requested = await page.evaluate((id) => {
    window.kanairo.actions.teleportToId(id)
    return Boolean(window.kanairo.runtime.teleport)
  }, angle.id)
  if (!requested) throw new Error(`Teleport did not register for ${angle.id}`)
  // Teleport is consumed by the physics step; applying a camera override before that
  // can silently be overwritten by the landmark's arrival yaw and pitch.
  await page.waitForFunction(() => !window.kanairo.runtime.teleport, null, { timeout: 30000 })
  if (angle.captureCamera)
    await page.evaluate(
      (camera) => Object.assign(window.kanairo.runtime.camera, camera),
      angle.captureCamera,
    )
  console.log(`teleported ${angle.id}`)
  await page.waitForTimeout(1600)
  const pose = await page.evaluate(() => {
    const r = window.kanairo.runtime
    const camera = window.kanairo.three?.camera
    return {
      player: { ...r.player },
      runtimeCamera: { ...r.camera },
      camera: camera
        ? {
            position: camera.position.toArray(),
            quaternion: camera.quaternion.toArray(),
            fov: camera.fov,
          }
        : null,
    }
  })
  if (
    angle.captureCamera?.yaw !== undefined &&
    Math.abs(pose.runtimeCamera.yaw - angle.captureCamera.yaw) > 0.01
  ) {
    throw new Error(`Camera yaw did not settle for ${angle.id}: ${pose.runtimeCamera.yaw}`)
  }
  const data = await page.evaluate(() => {
    const { gl, scene, camera } = window.kanairo.three
    // kanairo.frame() routes through the post chain when one is mounted, and falls back to a
    // plain render otherwise. Never call gl.render() here directly: it would silently skip grading.
    const frame = window.kanairo.frame ?? (() => gl.render(scene, camera))
    frame()
    return gl.domElement.toDataURL('image/png').split(',')[1]
  })
  await fs.writeFile(path.join(output, `${angle.file}.png`), Buffer.from(data, 'base64'))
  manifest.angles.push({ ...angle, ...pose })
  await fs.writeFile(
    path.join(output, selected ? `manifest-${selected}.json` : 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  )
  console.log(
    `${angle.file}: ${JSON.stringify(pose.player)} camera=${JSON.stringify(pose.runtimeCamera)}`,
  )
}
await fs.writeFile(
  path.join(output, `manifest-${selected}.json`),
  `${JSON.stringify(manifest, null, 2)}\n`,
)
await fs.writeFile(
  path.join(output, `browser-errors-${selected}.json`),
  `${JSON.stringify(errors, null, 2)}\n`,
)
await browser.close()
const manifests = await Promise.all(
  angles.map(async (angle) => {
    try {
      return JSON.parse(await fs.readFile(path.join(output, `manifest-${angle.id}.json`), 'utf8'))
    } catch {
      return null
    }
  }),
)
if (manifests.every(Boolean)) {
  const combined = { ...manifest, angles: manifests.flatMap((part) => part.angles) }
  await fs.writeFile(path.join(output, 'manifest.json'), `${JSON.stringify(combined, null, 2)}\n`)
  const combinedErrors = []
  for (const angle of angles) {
    try {
      combinedErrors.push(
        ...JSON.parse(
          await fs.readFile(path.join(output, `browser-errors-${angle.id}.json`), 'utf8'),
        ),
      )
    } catch {
      /* missing angle */
    }
  }
  await fs.writeFile(
    path.join(output, 'browser-errors.json'),
    `${JSON.stringify(combinedErrors, null, 2)}\n`,
  )
}
if (errors.length) console.warn(`Browser reported ${errors.length} error(s).`)
