import { CanvasTexture, SRGBColorSpace, RepeatWrapping, type MeshStandardMaterial } from 'three'

export interface FacadeTextureSet {
  map: CanvasTexture
  roughnessMap: CanvasTexture
  emissiveMap: CanvasTexture
}

function texture(draw: (ctx: CanvasRenderingContext2D) => void, size = 256, colour = true): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.scale(size / 512, size / 512)
    draw(ctx)
  }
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

/** Reusable, tileable texture atlases for Nairobi office and commercial facades. */
let sharedFacadeTextures: Record<'glass' | 'concrete', FacadeTextureSet> | undefined

export function createNairobiFacadeTextures(): Record<'glass' | 'concrete', FacadeTextureSet> {
  if (!sharedFacadeTextures) {
    sharedFacadeTextures = { glass: createFacade('glass'), concrete: createFacade('concrete') }
  }
  return sharedFacadeTextures
}

function createFacade(kind: 'glass' | 'concrete'): FacadeTextureSet {
  const rng = random(kind === 'glass' ? 1977 : 1984)
  const map = texture((c) => {
    c.fillStyle = kind === 'glass' ? '#243b4b' : '#aaa59b'
    c.fillRect(0, 0, 512, 512)
    if (kind === 'glass') {
      const cols = 8, rows = 8, cw = 64, rh = 64
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        c.fillStyle = rng() > 0.54 ? (rng() > 0.5 ? '#8397a0' : '#627f8c') : '#182c3a'
        c.fillRect(x * cw + 3, y * rh + 3, cw - 6, rh - 7)
        if (rng() > 0.72) {
          c.fillStyle = rng() > 0.5 ? '#ffcf83' : '#bedcf2'
          c.globalAlpha = 0.6
          c.fillRect(x * cw + 8, y * rh + 10, cw - 16, rh - 24)
          c.globalAlpha = 1
        }
      }
      c.fillStyle = '#a9b6bc'
      for (let p = 0; p <= 512; p += 64) { c.fillRect(p - 2, 0, 4, 512); c.fillRect(0, p - 2, 512, 4) }
    } else {
      for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 128) {
        c.fillStyle = `rgb(${155 + Math.floor(rng() * 28)},${151 + Math.floor(rng() * 28)},${140 + Math.floor(rng() * 25)})`
        c.fillRect(x + 2, y + 2, 124, 60)
        c.fillStyle = '#4b5558'
        c.fillRect(x + 15, y + 13, 98, 38)
        c.fillStyle = '#72858a'
        c.fillRect(x + 19, y + 16, 90, 32)
      }
      // Warm street-level shopfronts along the bottom tile row.
      c.fillStyle = '#6a4d35'; c.fillRect(0, 448, 512, 64)
      for (let x = 8; x < 512; x += 64) {
        c.fillStyle = '#b77c43'; c.fillRect(x, 455, 52, 49)
        c.fillStyle = rng() > 0.5 ? '#ffc879' : '#ffe0a3'; c.fillRect(x + 5, 460, 42, 39)
      }
    }
  })
  const roughnessMap = texture((c) => {
    c.fillStyle = kind === 'glass' ? '#454545' : '#d0d0d0'; c.fillRect(0, 0, 512, 512)
    if (kind === 'glass') {
      c.fillStyle = '#a0a0a0'; for (let p = 0; p < 512; p += 64) { c.fillRect(p - 2, 0, 4, 512); c.fillRect(0, p - 2, 512, 4) }
    } else {
      c.fillStyle = '#626262'; for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 128) c.fillRect(x + 15, y + 13, 98, 38)
    }
  }, 256, false)
  const emissiveMap = texture((c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 512, 512)
    if (kind === 'glass') {
      const light = random(2201)
      for (let y = 5; y < 512; y += 64) for (let x = 5; x < 512; x += 64) if (light() > 0.69) {
        c.fillStyle = light() > 0.5 ? '#94663b' : '#728b9e'; c.fillRect(x, y, 54, 52)
      }
    } else {
      c.fillStyle = '#9b6730'; c.fillRect(8, 455, 496, 49)
    }
  }, 256, false)
  return { map, roughnessMap, emissiveMap }
}

/** Use on facade materials; callers animate emissiveIntensity with the world's night level. */
export function applyFacadeTextures(material: MeshStandardMaterial, set: FacadeTextureSet): void {
  material.map = set.map
  material.roughnessMap = set.roughnessMap
  material.emissiveMap = set.emissiveMap
  material.emissive.set('#fff1d6')
  material.emissiveIntensity = 0
  material.roughness = 0.38
  material.metalness = 0.38
  material.needsUpdate = true
}
