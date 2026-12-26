#!/usr/bin/env node
/**
 * Look at the grade, and prove what the grade is doing.
 *
 * The environment capture tool teleports the player four times and takes about four minutes.
 * Tuning a colour pipeline needs a loop measured in seconds, and it needs the two frames to differ
 * in nothing but the pipeline: same pose, same time of day, same traffic. So this loads the city
 * once and writes two PNGs from one frame — the graded one, and a plain `gl.render()`.
 *
 *   node scripts/compare-grade.mjs --output /tmp/grade              # grade vs raw
 *   node scripts/compare-grade.mjs --colourpath --output /tmp/cp    # composer vs canvas, no curve
 *
 * `--colourpath` is the honesty check. With `?postfx=linear` the chain keeps its composer but the
 * curve becomes an identity, and the renderer's own tone mapping is switched off, so the only
 * difference between the two frames is the pipeline itself: buffers, blending, and the linear→sRGB
 * encode. Those frames must come out identical. If they do not, then whatever the grade appears to
 * add is really a colour-management error, and a prettier picture is a worse game. This is how the
 * pass found its first bug: the graded frames were 11 points darker and 25 points more saturated
 * than the raw ones, which read as bold colour grading and was actually a missing encode.
 *
 * Exits non-zero when the graded frame comes back empty — a composer with no RenderPass draws
 * nothing, shows the page background through the canvas, and reports no error at all.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
// The browser is a tool, not a product dependency: package.json deliberately does not carry it, so
// this resolves whatever is available and tells you how to get it if nothing is. Same contract as
// scripts/capture-environment.mjs.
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
    // Playwright's own installed browsers also work.
  }
}

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const option = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const base = option('--url', 'http://127.0.0.1:5173')
const output = path.resolve(option('--output', '/tmp/grade'))
const quality = option('--quality', 'high')
const hour = Number(option('--time', '12'))
const angle = option('--angle', 'archives')
const colourPath = flag('--colourpath')
// `--chain off` runs the same probes with the post pass unmounted, which is how you tell a bug in the
// chain apart from a limitation of the headless compositor.
const chain = option('--chain', colourPath ? 'linear' : 'full')

await fs.mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath, args: launchArgs, headless: true })

/** Load the city at a fixed pose and return the page, ready for one-shot comparisons. */
async function openScene(search) {
  const page = await browser.newPage({
    viewport: { width: 960, height: 540 },
    deviceScaleFactor: 1,
  })
  const messages = []
  // Streamed as well as collected: a run that times out is useless if the reason the page gave is
  // thrown away with it.
  page.on('console', (m) => {
    messages.push(`${m.type()}: ${m.text()}`)
    console.log(`  page ${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => {
    messages.push(`pageerror: ${String(e)}`)
    console.log(`  pageerror: ${String(e)}`)
  })
  await page.goto(`${base}/${search}`, { waitUntil: 'domcontentloaded', timeout: 300000 })
  await page.waitForFunction(() => window.kanairo?.game?.getState().sceneReady, null, {
    timeout: 300000,
  })
  await page.evaluate(
    ({ q, time, id }) => {
      window.kanairo.game
        .getState()
        .updateSettings({ quality: q, haze: 'clear', weather: 'off', muted: true, showHud: false })
      window.kanairo.runtime.time = time
      window.kanairo.actions.startGame()
      window.kanairo.actions.teleportToId(id)
    },
    { q: quality, time: hour, id: angle },
  )
  await page.waitForFunction(() => !window.kanairo.runtime.teleport, null, { timeout: 90000 })
  await page.waitForTimeout(1500)
  return { page, messages }
}

/**
 * Draw the same frame twice: once through whatever owns the frame (the post chain, if mounted) and
 * once with a bare `gl.render()`. `stripToneMapping` switches the renderer's own curve off, which
 * the colour-path check needs so that the two paths are meant to agree.
 */
async function shootPair(page, { stripToneMapping }) {
  return page.evaluate((strip) => {
    const { gl, scene, camera } = window.kanairo.three
    const before = gl.toneMapping
    if (strip) gl.toneMapping = 0
    const shoot = () => gl.domElement.toDataURL('image/png').split(',')[1]
    const graded = (() => {
      if (!window.kanairo.frame) return null
      window.kanairo.frame()
      return shoot()
    })()
    gl.render(scene, camera)
    const raw = shoot()
    gl.toneMapping = before
    return { graded, raw, toneMapping: gl.toneMapping, drawCalls: gl.info.render.calls }
  }, stripToneMapping)
}

const { page, messages } = await openScene(chain === 'full' ? '' : `?postfx=${chain}`)
const shots = await shootPair(page, { stripToneMapping: colourPath })

// Paused is a path worth photographing: the post chain takes rendering over from react-three-fiber
// by registering a frame priority, and while the game is paused the canvas runs in *demand* mode.
// Both are the kind of thing that shows up as a black screen and nothing else.
//
// The readback proves the chain can still draw. The page screenshot asks the real compositor for the
// frame — which is the only way to see a stale or empty canvas, and which is also, under headless
// SwiftShader, what crashes when the pause overlay's blurred backdrop comes up. So it is guarded: a
// crash here is reported as what it is, and `--chain off` decides whose crash it was.
let paused = 'not attempted'
try {
  await page.evaluate(() => window.kanairo.game.getState().setPhase('paused'))
  await page.waitForTimeout(1000)
  const drawn = await page.evaluate(() => {
    if (!window.kanairo.frame) return null
    window.kanairo.frame()
    return window.kanairo.three.gl.domElement.toDataURL('image/png').split(',')[1]
  })
  if (drawn) await fs.writeFile(path.join(output, 'paused.png'), Buffer.from(drawn, 'base64'))
  paused = drawn ? 'drew a frame' : 'no frame renderer registered'
} catch (error) {
  paused = `crashed: ${String(error).split('\n')[0]}`
}
await browser.close()

const noise = messages.filter((m) => /shader|program|GLSL|webgl|error/i.test(m))
console.log(noise.length ? noise.slice(0, 12).join('\n') : 'no shader/webgl messages')
console.log(
  `renderer toneMapping ${shots.toneMapping} (7 = Neutral), draw calls ${shots.drawCalls}`,
)
console.log(`while paused: ${paused}`)
if (!shots.graded) {
  console.log('NO FRAME RENDERER REGISTERED — the post chain is not mounted at this quality level.')
  process.exit(1)
}
await fs.writeFile(path.join(output, 'graded.png'), Buffer.from(shots.graded, 'base64'))
await fs.writeFile(path.join(output, 'raw.png'), Buffer.from(shots.raw, 'base64'))

const script = `
import sys
from PIL import Image, ImageStat, ImageChops
def st(p):
    im = Image.open(p).convert('RGB'); px = list(im.getdata())
    s = ImageStat.Stat(im)
    lum = sorted(0.2126*r+0.7152*g+0.0722*b for r,g,b in px[::31])
    sat = sum(((max(r,g,b)-min(r,g,b))/max(r,g,1)) for r,g,b in px[::31])/(len(px)//31)
    return s.mean[0], sum(s.stddev)/3, sat*100, lum[len(lum)//20], lum[len(lum)*19//20]
a = st('${output}/raw.png')
b = st('${output}/graded.png')
diff = ImageChops.difference(Image.open('${output}/raw.png').convert('RGB'), Image.open('${output}/graded.png').convert('RGB'))
stat = ImageStat.Stat(diff)
print(f"canvas      mean {a[0]:6.1f}  sd {a[1]:5.1f}  sat {a[2]:4.1f}%  p5/p95 {a[3]:4.0f}/{a[4]:4.0f}")
print(f"composer    mean {b[0]:6.1f}  sd {b[1]:5.1f}  sat {b[2]:4.1f}%  p5/p95 {b[3]:4.0f}/{b[4]:4.0f}")
print(f"mean delta {stat.mean[0]:6.2f}   worst channel delta {max(e[1] for e in stat.extrema):5.0f}")
sys.exit(0)
`
await fs.writeFile('/tmp/grade-stats.py', script)
console.log(
  execFileSync('/tmp/bpyenv/bin/python', ['/tmp/grade-stats.py'], { encoding: 'utf8' }).trim(),
)
