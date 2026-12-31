import { CanvasTexture, DataTexture, RGBAFormat, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'

export interface NairobiPBRTextures {
  asphaltMap: Texture
  roughnessMap: Texture
  cabroMap: Texture
  dispose: () => void
}

/** Procedural surface textures shared by the mapped ground and optional street meshes. */
let sharedPbrTextures: NairobiPBRTextures | undefined

export function createNairobiPBRTextures(): NairobiPBRTextures {
  if (sharedPbrTextures) return sharedPbrTextures
  // Unit tests and server rendering have no DOM; use tiny equivalent maps there.
  if (typeof document === 'undefined') {
    const solid = (colour: [number, number, number]) => {
      const bytes = new Uint8Array(4 * 4 * 4)
      for (let i = 0; i < 16; i++) bytes.set([...colour, 255], i * 4)
      const texture = new DataTexture(bytes, 4, 4, RGBAFormat)
      texture.wrapS = texture.wrapT = RepeatWrapping
      texture.needsUpdate = true
      return texture
    }
    const asphaltMap = solid([45, 47, 50])
    const roughnessMap = solid([190, 190, 190])
    const cabroMap = solid([139, 133, 124])
    sharedPbrTextures = { asphaltMap, roughnessMap, cabroMap, dispose: () => undefined }
    return sharedPbrTextures
  }
  const asphalt = document.createElement('canvas')
  const roughness = document.createElement('canvas')
  const cabro = document.createElement('canvas')
  asphalt.width = asphalt.height = roughness.width = roughness.height = 256
  cabro.width = cabro.height = 256
  const a = asphalt.getContext('2d')!
  const r = roughness.getContext('2d')!
  const c = cabro.getContext('2d')!
  a.fillStyle = '#22252a'; a.fillRect(0, 0, 256, 256)
  r.fillStyle = 'rgb(190,190,190)'; r.fillRect(0, 0, 256, 256)

  let seed = 0x4e414952
  const random = () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5) | 0
    let value = Math.imul(seed ^ (seed >>> 7), 61 | seed) ^ seed
    value = (value ^ (value >>> 14)) >>> 0
    return value / 4294967296
  }
  // The aggregate: crushed stone in a black binder. Small, many, and wide apart in tone, because
  // a road whose grit is blurred into one grey wash is the difference between tarmac and a
  // flat sheet. A few flecks are quartz-light, and the binder between the stones is nearly black.
  for (let i = 0; i < 11000; i++) {
    const x = random() * 256, y = random() * 256
    const size = random() > 0.72 ? 2 : 1
    const shade = 14 + Math.floor(random() * 64)
    a.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`
    a.fillRect(x, y, size, size)
    const value = 120 + Math.floor(random() * 135)
    r.fillStyle = `rgb(${value},${value},${value})`
    r.fillRect(x, y, size, size)
  }
  for (const x of [56, 102, 154, 202]) {
    a.fillStyle = 'rgba(10,12,15,0.24)'; a.fillRect(x - 11, 0, 22, 256)
    r.fillStyle = 'rgba(120,120,120,0.35)'; r.fillRect(x - 9, 0, 18, 256)
  }
  a.strokeStyle = '#111317'; a.lineWidth = 2
  for (let crack = 0; crack < 10; crack++) {
    a.beginPath()
    let x = random() * 256, y = random() * 256
    a.moveTo(x, y)
    for (let segment = 0; segment < 5; segment++) {
      x += (random() - 0.5) * 50; y += random() * 45; a.lineTo(x, y)
    }
    a.stroke()
  }
  // Road markings remain provided by the OSM decal geometry, not painted into this tile.
  c.fillStyle = '#8b857c'; c.fillRect(0, 0, 256, 256)
  for (let row = 0; row < 16; row++) {
    const offset = (row % 2) * 8
    for (let col = -1; col < 17; col++) {
      const tone = 122 + Math.floor(random() * 26)
      c.fillStyle = `rgb(${tone + 8},${tone},${tone - 6})`
      c.fillRect(col * 16 + offset + 1, row * 16 + 1, 14, 14)
    }
  }
  const asphaltMap = new CanvasTexture(asphalt)
  asphaltMap.wrapS = asphaltMap.wrapT = RepeatWrapping
  asphaltMap.colorSpace = SRGBColorSpace
  const roughnessMap = new CanvasTexture(roughness)
  roughnessMap.wrapS = roughnessMap.wrapT = RepeatWrapping
  const cabroMap = new CanvasTexture(cabro)
  cabroMap.wrapS = cabroMap.wrapT = RepeatWrapping
  cabroMap.colorSpace = SRGBColorSpace
  // Roads are seen at a grazing angle almost all the time, and that is exactly when a texture
  // without anisotropic filtering turns to mush: the lane lines and the aggregate smear away
  // tens of metres ahead of the car. Eight times the filtering is what keeps them crisp.
  for (const map of [asphaltMap, roughnessMap, cabroMap]) map.anisotropy = 8
  sharedPbrTextures = {
    asphaltMap,
    roughnessMap,
    cabroMap,
    // Shared module-lifetime textures stay valid across React StrictMode remounts.
    dispose: () => undefined,
  }
  return sharedPbrTextures
}
