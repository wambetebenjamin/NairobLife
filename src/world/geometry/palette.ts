/**
 * The colours of Nairobi, as far as a procedural city can carry them: cream and grey
 * concrete downtown, grey Nairobi stone, tinted glass on the newer towers, and painted
 * mabati (iron sheet) roofs on everything low.
 *
 * Colours are authored as sRGB hex and converted once to linear RGB, which is what
 * three.js expects in vertex colour attributes.
 */
import { hash01 } from '../../core/random'

export type RGB = readonly [number, number, number]

function channelToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

/** "#rrggbb" -> linear RGB in 0..1. */
export function hexToLinear(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16)
  return [
    channelToLinear(((n >> 16) & 255) / 255),
    channelToLinear(((n >> 8) & 255) / 255),
    channelToLinear((n & 255) / 255),
  ]
}

const palette = (...hex: string[]): RGB[] => hex.map(hexToLinear)

export function scale(c: RGB, k: number): RGB {
  return [c[0] * k, c[1] * k, c[2] * k]
}

export function pick<T>(list: readonly T[], id: number, salt: number): T {
  return list[Math.min(list.length - 1, Math.floor(hash01(id, salt) * list.length))]
}

// ------------------------------------------------------------------ buildings

/** Painted render: the low and mid-rise bulk of the CBD.
 *
 * Nairobi's downtown is cream and ochre and oxide-red, not chalk. Every entry here used to sit
 * between `#c7c1b4` and `#e8e4da` — a palette whose brightest tone was within a whisker of white —
 * and under a midday sun with a bloom pass on, a whole street of those reads as one washed-out
 * slab. The mix is deliberately weighted to mid tones now, with terracotta and umber for warmth and
 * a couple of creams kept back for variety, so a block has something to sit against.
 *
 * Measured in `world/geometry/palette.test.ts`: mean luminance, and the spread that has to survive
 * the ±10% per-building jitter, because contrast between neighbours is the thing that was lost.
 */
export const WALLS_MASONRY = palette(
  '#c8b894', // sand render, the everyday wall of a 1970s shop block
  '#b39a72', // ochre
  '#9c8c78', // dusty ochre grey, sun-bleached but still warm
  '#8c533e', // terracotta, the oxide colour paint is mixed from
  '#a8674c', // faded brick
  '#7d6a58', // weathered tan
  '#b9a887', // light sand, one of the two kept for airiness
  '#93876f', // olive grey
  '#6e6259', // umber, the tone a wall goes to after a decade of rain
  '#c0a383', // wheat
  '#8f7f6a', // stone-tinted render
  '#a15b46', // iron-oxide red
  '#7c8578', // pale sage, painted concrete that has gone green in the shade
  '#d0c3a4', // cream, the palest thing allowed on a facade
)

/**
 * Bare and painted concrete for the taller blocks, which are rarely colourful.
 *
 * Weathered rather than pale: the difference between a tower that reads as concrete and one that
 * reads as a white card is that the first has stain, aggregate and shadow in it. The lightest entry
 * is `#a2988a`, and the anchor `#6e6a63` is what a block looks like once its shuttering has left
 * lines and the rain has found them.
 */
export const WALLS_CONCRETE = palette(
  '#8d887e', // bare concrete, warm grey
  '#7d7a72', // board-marked concrete
  '#6e6a63', // rain-stained concrete
  '#9a9186', // painted concrete, still going
  '#847a6c', // aggregate and dust
  '#948f88', // precast panel
  '#726b60', // the shade side of a tower
  '#a2988a', // sun-facing, bleached
  '#8a8478', // painted, weathered to mud
)

/** Dressed grey "Nairobi stone", common on older and institutional buildings. */
export const WALLS_STONE = palette('#7f8285', '#8a8b87', '#938f88', '#787b7d')

/** Curtain-wall glass tints for the towers. */
export const WALLS_GLASS = palette(
  '#5f8098',
  '#6b93a8',
  '#557a83',
  '#7f9aa6',
  '#8a7a66',
  '#4f6f8a',
  '#6c8f86',
)

export const ROOFS_FLAT = palette('#8d8a84', '#9a968e', '#7f7c78', '#a39e94', '#86827b')

/** Mabati: corrugated iron sheets, painted or left to weather. */
export const ROOFS_MABATI = palette(
  '#8e4a3a',
  '#9c5744',
  '#7d4034',
  '#4f7358',
  '#4d6a86',
  '#a9adb0',
  '#7d7065',
  '#8a8f94',
  '#a0523d',
)

// ------------------------------------------------------------------ ground

export const GROUND = {
  /** Whatever lies between the mapped features downtown: worn paving, dust, hardstanding. */
  earth: hexToLinear('#a29a8c'),
  // Sun-bleached and dusty rather than fresh black tarmac.
  asphalt: hexToLinear('#4e4f52'),
  asphaltMajor: hexToLinear('#47494d'),
  asphaltWorn: hexToLinear('#5b5a59'),
  sidewalk: hexToLinear('#b5aea2'),
  footway: hexToLinear('#b8a98f'),
  paving: hexToLinear('#bcb09a'),
  steps: hexToLinear('#9a958c'),
  marking: hexToLinear('#e9e6da'),
  /** Nairobi's avenues are divided by a double yellow, faded by sun and dust. */
  markingYellow: hexToLinear('#c99a2e'),
  /** The wheel path in a lane: bitumen polished dark by years of tyres. */
  tyreTrack: hexToLinear('#383a3d'),
  /** Where the tarmac runs into the kerb: the gutter a street drains along, and its dust. */
  gutter: hexToLinear('#404146'),
  /** The ground in a building's shadow, at the seam where wall meets pavement. */
  contact: hexToLinear('#7a746a'),
  /** Kerb stones, and the black blocks painted on every other one along the main streets. */
  kerb: hexToLinear('#d3cdc1'),
  kerbPaint: hexToLinear('#2c2c2e'),
  rail: hexToLinear('#5b4f47'),
  ballast: hexToLinear('#8a8177'),
  concrete: hexToLinear('#9d9a94'),
  concreteDark: hexToLinear('#7f7c77'),
} as const

export const AREA_COLOURS = {
  park: hexToLinear('#6f9a4e'),
  garden: hexToLinear('#79a556'),
  grass: hexToLinear('#86a85c'),
  wood: hexToLinear('#56803f'),
  water: hexToLinear('#3c6a7c'),
  parking: hexToLinear('#77777a'),
  pitch: hexToLinear('#6aa35a'),
  plaza: hexToLinear('#c3b8a2'),
} as const

// ------------------------------------------------------------------ trees

/**
 * Leaf greens. The last two are the yellow-olive of the fever trees (yellow-barked
 * acacias) that shade the parks and the roads around Parliament.
 */
export const TREE_GREENS = palette(
  '#4f7d3a',
  '#5d8a3f',
  '#3f6e36',
  '#6b9446',
  '#47733f',
  '#59803a',
  '#7c8a3c',
  '#8a8d47',
)
/** Jacaranda in bloom: Nairobi turns purple every October and November. */
export const TREE_JACARANDA = palette('#8f6fc4', '#a07fd0', '#7f62b5')
/** Nandi flame. */
export const TREE_FLAME = palette('#c9552f')
export const TREE_TRUNK = hexToLinear('#5c4a3a')
