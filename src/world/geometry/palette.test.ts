/**
 * The city's colours, checked as numbers.
 *
 * The playtest said the CBD buildings were washed out and whitish. Nothing in the render pipeline
 * was wrong: the wall palette simply had no middle in it. Fourteen entries, and the brightest
 * (`#e8e4da`) is within a whisker of white in linear terms too, so a whole street of sunlit facades
 * landed on the same chalk and lost every edge to bloom. Deepening the palette is a change you
 * cannot review by eye on a laptop in a dark room — so the rule it has to satisfy is written down
 * and measured here, along with the anchors the brief named.
 *
 * `WALLS_*` are linear-light triples (`hexToLinear`), so a value of 0.5 is roughly 0.74 in sRGB
 * terms: bright paint, not a light source.
 */
import { describe, expect, it } from 'vitest'
import { hexToLinear, ROOFS_FLAT, WALLS_CONCRETE, WALLS_MASONRY, WALLS_STONE, type RGB } from './palette'

const luma = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
const mean = (list: RGB[]) => list.reduce((sum, c) => sum + luma(c), 0) / list.length

const describeTone = (label: string, list: RGB[]) => {
  const values = list.map(luma)
  return {
    label,
    mean: mean(list),
    min: Math.min(...values),
    max: Math.max(...values),
    /** Paint is warm when the red channel leads the blue one: cream, ochre, terracotta, umber. */
    warm: list.filter((c) => c[0] > c[2]).length / list.length,
  }
}

describe('the wall palette', () => {
  it('has no near-white entry to blow out under a midday sun', () => {
    for (const tone of [describeTone('masonry', WALLS_MASONRY), describeTone('concrete', WALLS_CONCRETE)]) {
      // 0.6 linear is about #cdcdcd: light paint, and the ceiling a facade can be before a street
      // stops having edges. The old palette's brightest was 0.78.
      expect(tone.max, `${tone.label} brightest wall`).toBeLessThan(0.6)
      expect(tone.mean, `${tone.label} mean wall`).toBeLessThan(0.38)
      expect(tone.mean, `${tone.label} mean wall`).toBeGreaterThan(0.15) // ... and not soot
    }
  })

  it('is anchored on the Nairobi tones the brief asked for', () => {
    const has = (list: RGB[], hex: string) =>
      list.some((c) => c.every((channel, i) => Math.abs(channel - hexToLinear(hex)[i]) < 1e-9))
    expect(has(WALLS_MASONRY, '#8c533e')).toBe(true) // terracotta
    expect(has(WALLS_MASONRY, '#9c8c78')).toBe(true) // dusty ochre grey
    expect(has(WALLS_CONCRETE, '#6e6a63')).toBe(true) // rain-stained concrete
  })

  it('drops the chalk the city used to be painted with', () => {
    const walls = [...WALLS_MASONRY, ...WALLS_CONCRETE]
    const same = (a: RGB, b: RGB) => a.every((channel, i) => Math.abs(channel - b[i]) < 1e-9)
    for (const gone of ['#e8e4da', '#e3d7bd', '#d9cdb2', '#d6c7a9'])
      expect(walls.some((c) => same(c, hexToLinear(gone))), gone).toBe(false)
    // And nothing brighter than the palest tone that stayed, so the top of the range came down
    // along with the middle of it.
    const ceiling = luma(hexToLinear('#d0c3a4')) * 1.001
    for (const c of walls) expect(luma(c)).toBeLessThanOrEqual(ceiling)
  })

  it('leaves a street with something to sit against', () => {
    // Contrast between neighbours is what the washed-out look actually was: fourteen tones all
    // bunched at the top of the range. A 2.5x spread of linear luma survives the ±10% jitter
    // buildings.ts applies per way, so one block is sand and the next is oxide red.
    const masonry = describeTone('masonry', WALLS_MASONRY)
    const concrete = describeTone('concrete', WALLS_CONCRETE)
    expect(masonry.max / masonry.min).toBeGreaterThan(2.5)
    expect(concrete.max / concrete.min).toBeGreaterThan(1.8)
  })

  it('is a warm city, not a blue-grey one', () => {
    expect(describeTone('masonry', WALLS_MASONRY).warm).toBeGreaterThanOrEqual(0.85)
    expect(describeTone('concrete', WALLS_CONCRETE).warm).toBeGreaterThan(0.6)
    // Dressed stone is the exception, and should stay grey: it is granite, not paint.
    expect(describeTone('stone', WALLS_STONE).warm).toBeLessThan(1)
  })

  it('came down from the chalk this palette replaced', () => {
    // A regression guard with a memory. These are the fourteen entries that were here before the
    // playtest report — the actual colours the "washed-out whitish buildings" complaint was about —
    // written out so nobody drifts back toward them while "brightening the facades".
    const chalk = [
      '#d9cdb2', '#e3d7bd', '#cfc0a0', '#c7c1b4', '#b9b4aa', '#e8e4da', '#d6c7a9',
      '#c8ad82', '#cfab8c', '#c29a82', '#b3c4c7', '#bccab8', '#dcc9b6', '#bfb7a8',
    ].map(hexToLinear)
    expect(mean(WALLS_MASONRY)).toBeLessThan(mean(chalk) - 0.15)
    expect(Math.max(...WALLS_MASONRY.map(luma))).toBeLessThan(Math.max(...chalk.map(luma)))
  })

  it('still has light paint in it, so a city is not made of mud', () => {
    // The failure mode of "deepen the palette" is a CBD that looks like it was dug out of the
    // ground. Nairobi's walls really are cream and sand in places; they are just not white.
    expect(WALLS_MASONRY.filter((c) => luma(c) > 0.3).length).toBeGreaterThanOrEqual(3)
    expect(WALLS_CONCRETE.filter((c) => luma(c) > 0.2).length).toBeGreaterThanOrEqual(2)
    // And a roof still has to read against the wall it caps: both palettes exist in the same band
    // without one of them being the whole range.
    expect(mean(ROOFS_FLAT)).toBeGreaterThan(0.15)
    expect(mean(WALLS_STONE)).toBeGreaterThan(0.15)
  })
})
