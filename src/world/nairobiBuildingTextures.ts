import {
  CanvasTexture,
  DataTexture,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
  type MeshStandardMaterial,
  type Texture,
} from 'three'

/** A facade: the colour the light sees, how matte each part is, and the lamps behind it. */
export interface FacadeTextureSet {
  map: Texture
  roughnessMap: Texture
  emissiveMap: Texture
}

/**
 * `kind` textures, drawn on a canvas — or, with no canvas (tests, a worker), a flat tile that
 * carries the same average colour and roughness. A material must be buildable anywhere: crashing
 * because a facade wanted a `<canvas>` is not an option.
 */
function fallback(rgb: [number, number, number], rough = 1): DataTexture {
  const data = new Uint8Array(4 * 4 * 4)
  for (let i = 0; i < 16; i++) {
    data[i * 4] = rgb[0]
    data[i * 4 + 1] = rgb[1]
    data[i * 4 + 2] = rgb[2]
    data[i * 4 + 3] = Math.round(rough * 255)
  }
  const texture = new DataTexture(data, 4, 4, RGBAFormat, UnsignedByteType)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.needsUpdate = true
  return texture
}

function texture(
  draw: (ctx: CanvasRenderingContext2D) => void,
  flat: [number, number, number],
  colour = true,
): Texture {
  const canvas = typeof document === 'undefined' ? undefined : document.createElement('canvas')
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return fallback(flat)
  canvas.width = 256
  canvas.height = 256
  ctx.scale(0.5, 0.5)
  draw(ctx)
  const result = new CanvasTexture(canvas)
  result.wrapS = result.wrapT = RepeatWrapping
  if (colour) result.colorSpace = SRGBColorSpace
  result.anisotropy = 4
  return result
}

function random(seed: number) {
  let n = seed >>> 0
  return () => {
    n = (n * 1664525 + 1013904223) >>> 0
    return n / 0x100000000
  }
}

/**
 * How matte each part of a facade is, as a multiplier on the material's own roughness.
 *
 * Nothing here is allowed to be polished. Roughness is what separates a building with glass
 * windows in a masonry frame from a mirrored box: a pane at 0.2 reflects the sky like a mirror,
 * and every tall building in the city starts looking like one slab. So the darkest value below is
 * 0.78 of the material's 0.82 — glass still reads smoother and darker than the frame around it,
 * which is the whole point, but it never turns into a mirror.
 */
/**
 * The colour the facade tiles are painted with, as constants rather than literals.
 *
 * These are the tones that get *multiplied* into every building in the city, because `map` and the
 * per-building vertex colour are two inputs to one diffuse term. Draw a tile whose average is a
 * mid grey and every wall in the CBD converges on that grey — saturated cream, terracotta and
 * oxide all end up the same washed-out chalk, which is exactly what the playtest reported. So the
 * base is bright and near-neutral, and the *detail* — joints, weathering, openings — is what the
 * tile is there to add. world/materials/buildingMaterial.test.ts holds these to that rule.
 */
const TILE_CURTAIN_FRAME = '#ded8cc' // mullion and transom: bright, warm, unsaturated
const TILE_MASONRY_BASE = '#ddd7c9' // plaster between the blocks
const TILE_OPENING = '#3b3d3f' // the reveal inside an opening: this is dark, and small
const TILE_PANE = ['#5d6a74', '#4b5a66', '#2f3b46'] // glass, tinted but not blue-by-default
const TILE_JOINT = 'rgba(70, 64, 56, 0.38)' // mortar, and the rain line under a sill
const TILE_SHOP = ['#8a5a34', '#c98a4a'] // ground-floor joinery, the one warm note

const MATTE_FRAME = '#ececec' // painted concrete, stone, brick: the dullest thing on the facade
const MATTE_PANE = '#d4d4d4' // a window: smoother than its frame, never a mirror
const MATTE_SHADE = '#dedede' // the recess of an opening, and masonry joints

/** Reusable, tileable texture atlases for Nairobi office and commercial facades. */
let sharedFacadeTextures: Record<'glass' | 'concrete', FacadeTextureSet> | undefined

export function createNairobiFacadeTextures(): Record<'glass' | 'concrete', FacadeTextureSet> {
  if (!sharedFacadeTextures) {
    sharedFacadeTextures = { glass: createFacade('glass'), concrete: createFacade('concrete') }
  }
  return sharedFacadeTextures
}

/**
 * One facade tile.
 *
 * `glass` is the curtain-wall set: a grid of framed panes set into a concrete mullion frame, with
 * spandrels banding each floor. `concrete` is the masonry set: plaster blocks, punched openings
 * and a row of shopfronts at the bottom. Both are drawn as *frames with openings in them*, so a
 * building seen from 300 m reads as a building with windows, not as one reflective sheet.
 */
function createFacade(kind: 'glass' | 'concrete'): FacadeTextureSet {
  const rng = random(kind === 'glass' ? 1977 : 1984)
  const map = texture((c) => {
    if (kind === 'glass') {
      // The frame first: bright, warm concrete, floor by floor a shade different so a tall wall
      // has weathering in it rather than being one flat plate.
      c.fillStyle = TILE_CURTAIN_FRAME
      c.fillRect(0, 0, 512, 512)
      for (let y = 0; y < 512; y += 64) {
        c.fillStyle = `rgb(${218 + Math.floor(rng() * 20)},${212 + Math.floor(rng() * 20)},${198 + Math.floor(rng() * 20)})`
        c.fillRect(0, y, 512, 64)
        // A spandrel over each window: the slab edge, painted the same colour as the frame.
        c.fillStyle = TILE_JOINT
        c.fillRect(0, y + 50, 512, 14)
      }
      const cols = 8,
        rows = 8,
        cw = 64,
        rh = 64
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          // The opening, then the glass in it, then the reveal round the glass.
          c.fillStyle = TILE_OPENING
          c.fillRect(x * cw + 7, y * rh + 7, cw - 14, rh - 21)
          c.fillStyle = TILE_PANE[Math.floor(rng() * TILE_PANE.length)]
          c.fillRect(x * cw + 10, y * rh + 10, cw - 20, rh - 27)
          if (rng() > 0.78) {
            // Blinds, a card on the sill, a ceiling light left on.
            c.fillStyle = rng() > 0.5 ? '#d8c39c' : '#aab9c0'
            c.globalAlpha = 0.5
            c.fillRect(x * cw + 12, y * rh + 12, cw - 24, (rh - 31) * (0.3 + rng() * 0.5))
            c.globalAlpha = 1
          }
        }
      // Mullion highlights: the frame catches the sky along its edge, which is what makes the
      // grid legible from a distance.
      c.fillStyle = 'rgba(252, 250, 244, 0.55)'
      for (let p = 0; p <= 512; p += 64) {
        c.fillRect(p - 7, 0, 3, 512)
        c.fillRect(0, p - 7, 512, 3)
      }
    } else {
      c.fillStyle = TILE_MASONRY_BASE
      c.fillRect(0, 0, 512, 512)
      for (let y = 0; y < 512; y += 64)
        for (let x = 0; x < 512; x += 128) {
          // Plaster block, perched on a mortar joint.
          c.fillStyle = `rgb(${228 + Math.floor(rng() * 22)},${222 + Math.floor(rng() * 22)},${208 + Math.floor(rng() * 24)})`
          c.fillRect(x + 2, y + 2, 124, 60)
          c.fillStyle = TILE_JOINT
          c.fillRect(x + 2, y + 60, 124, 4)
          c.fillRect(x + 124, y + 2, 4, 60)
          // Opening: reveal, glass, sill.
          c.fillStyle = TILE_OPENING
          c.fillRect(x + 15, y + 13, 98, 38)
          c.fillStyle = TILE_PANE[Math.floor(rng() * TILE_PANE.length)]
          c.fillRect(x + 19, y + 16, 90, 32)
          c.fillStyle = 'rgba(248, 244, 236, 0.8)'
          c.fillRect(x + 15, y + 51, 98, 4)
        }
      // Warm street-level shopfronts along the bottom tile row.
      c.fillStyle = TILE_SHOP[0]
      c.fillRect(0, 448, 512, 64)
      for (let x = 8; x < 512; x += 64) {
        c.fillStyle = TILE_SHOP[1]
        c.fillRect(x, 455, 52, 49)
        c.fillStyle = rng() > 0.5 ? '#ffc879' : '#ffe0a3'
        c.fillRect(x + 5, 460, 42, 39)
      }
    }
  }, kind === 'glass' ? [222, 216, 204] : [221, 215, 201])

  const roughnessMap = texture(
    (c) => {
      c.fillStyle = MATTE_FRAME
      c.fillRect(0, 0, 512, 512)
      if (kind === 'glass') {
        c.fillStyle = MATTE_PANE
        for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 64) c.fillRect(x + 10, y + 10, 44, 37)
        c.fillStyle = MATTE_SHADE
        for (let y = 0; y < 512; y += 64) c.fillRect(0, y + 50, 512, 14)
      } else {
        c.fillStyle = MATTE_SHADE
        for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 128) c.fillRect(x + 2, y + 60, 124, 4)
        c.fillStyle = MATTE_PANE
        for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 128) c.fillRect(x + 15, y + 13, 98, 38)
      }
    },
    [236, 236, 236],
    false,
  )

  const emissiveMap = texture(
    (c) => {
      c.fillStyle = '#000'
      c.fillRect(0, 0, 512, 512)
      if (kind === 'glass') {
        const light = random(2201)
        for (let y = 10; y < 512; y += 64)
          for (let x = 10; x < 512; x += 64)
            if (light() > 0.69) {
              c.fillStyle = light() > 0.5 ? '#94663b' : '#728b9e'
              c.fillRect(x, y, 44, 37)
            }
      } else {
        c.fillStyle = '#9b6730'
        c.fillRect(13, 461, 486, 39)
      }
    },
    [0, 0, 0],
    false,
  )
  return { map, roughnessMap, emissiveMap }
}

/**
 * Use on facade materials; callers animate emissiveIntensity with the world's night level.
 *
 * The two numbers are the whole difference between a city of buildings and a city of mirrored
 * boxes. Metalness 0.16 puts a little of the sky in the frames' paint without turning the wall
 * into a metal shell; roughness 0.82, multiplied by a map that never goes below 0.83 of it, keeps
 * every part of the facade matte enough that you read the *shape* of the windows rather than a
 * reflection of the clouds in them.
 */
export function applyFacadeTextures(material: MeshStandardMaterial, set: FacadeTextureSet): void {
  material.map = set.map
  material.roughnessMap = set.roughnessMap
  material.emissiveMap = set.emissiveMap
  material.emissive.set('#fff1d6')
  material.emissiveIntensity = 0
  material.roughness = 0.82
  material.metalness = 0.16
  material.envMapIntensity = 0.35
  material.needsUpdate = true
}
