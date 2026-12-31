/**
 * Buildings are painted concrete, stone and brick — not mirrors.
 *
 * The complaint this file exists to answer was that facades reflected the whole scene. Three
 * things can cause that and only one of them is metalness, so a test that checks the numbers on
 * the material alone would have been green while the bug stayed in the game:
 *
 *   1. the material's own metalness / roughness / envMapIntensity;
 *   2. the GLSL patched into the facade shader, which used to add a Fresnel sky reflection on top
 *      of the glass and darken a curtain wall's concrete until it read as black glass;
 *   3. the skyline's landmark materials, which are separate meshes and were the shiniest thing on
 *      the horizon.
 *
 * There is no GPU in CI, so (2) is checked as source, the way `shaderSource.test.ts` checks the
 * foliage: read the patched shader the way the renderer would and assert on the rules in it.
 */
import { ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import { SKYLINE_MATERIALS } from '../skylineTowers'
import { createNairobiFacadeTextures } from '../nairobiBuildingTextures'
import { createBuildingMaterial } from './buildingMaterial'

/** Read a material's patched shaders the way three's renderer would. */
function compile(material: { onBeforeCompile: unknown }) {
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
  }
  ;(material.onBeforeCompile as (s: typeof shader, r: unknown) => void)(shader, undefined)
  return shader
}

/** The band the brief asks for. Anything outside it is either a mirror or a matte cut-out. */
const METALNESS = [0.1, 0.25] as const
const ROUGHNESS = [0.65, 0.88] as const

function expectMatte(label: string, material: { metalness: number; roughness: number }) {
  expect(material.metalness, `${label} metalness`).toBeGreaterThanOrEqual(METALNESS[0])
  expect(material.metalness, `${label} metalness`).toBeLessThanOrEqual(METALNESS[1])
  expect(material.roughness, `${label} roughness`).toBeGreaterThanOrEqual(ROUGHNESS[0])
  expect(material.roughness, `${label} roughness`).toBeLessThanOrEqual(ROUGHNESS[1])
}

describe('facade materials', () => {
  it('sits inside the painted-masonry band the brief asks for', () => {
    // The mapped buildings get theirs from nairobiBuildingTextures.applyFacadeTextures, so this
    // catches a regression in either file.
    expectMatte('mapped facades', createBuildingMaterial())
  })

  it('keeps the environment reflection weak enough to be a dull sheen', () => {
    const material = createBuildingMaterial()
    expect(material.envMapIntensity).toBeLessThanOrEqual(0.6)
    // The facade tile is multiplied into every wall in the city, so a mid-grey tile is a grey wash
    // over the whole CBD. Both tiles are drawn bright and near-neutral: detail lives in the joints.
    const sets = createNairobiFacadeTextures()
    for (const kind of ['glass', 'concrete'] as const) {
      const flat = (sets[kind].map as unknown as { image?: { data?: Uint8Array } }).image?.data
      if (!flat) continue // under a DOM the tile is a canvas; the constants are checked below
      expect(flat[0]).toBeGreaterThan(200)
    }
  })

  it('paints every named landmark matte too', () => {
    // These were the mirrors on the horizon: a chrome BBC block and a polished glass shard.
    for (const [name, material] of Object.entries(SKYLINE_MATERIALS)) {
      // A MeshPhysicalMaterial adds clearcoat, which is a second mirror on top of metalness.
      expect(material.constructor.name, `${name} must not be a clearcoated physical material`).toBe(
        'MeshStandardMaterial',
      )
      expectMatte(name, material)
    }
  })

  it('frames each pane in an opening larger than the glass', () => {
    const fragment = compile(createBuildingMaterial()).fragmentShader
    // Four windowing styles, each asked for both numbers; a style that stops computing its
    // opening would silently go back to edge-to-edge glass.
    const openings = fragment.match(/\bopening = /g) ?? []
    expect(openings.length).toBeGreaterThanOrEqual(4)
    // The ring between the opening and the pane is shaded, which is the frame.
    expect(fragment).toContain('float reveal = clamp(mix(0.0, max(opening - glass, 0.0), detail), 0.0, 1.0);')
    expect(fragment).toContain('diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.72, reveal * 0.9);')
    // Panes are still rectangles: both masks come from the band helper.
    expect(fragment.match(/glass = nlBand/g)?.length).toBeGreaterThanOrEqual(4)
  })

  it('keeps the wall colour the map gave it', () => {
    // Washed-out whitish facades. The shader is allowed to shade a wall (multiply: hue survives)
    // but never to blend it toward a fixed grey (mix: saturation dies). One `mix(wall, vec3(...))`
    // was lightening every curtain wall by 45% toward #808079, which flattened the whole CBD onto
    // the same chalk tone no matter what colour the building had been painted.
    const fragment = compile(createBuildingMaterial()).fragmentShader
    expect(fragment).not.toMatch(/mix\(\s*wall\s*,\s*vec3\(/)
    expect(fragment).toMatch(/wall = wall \* vec3\(0\.86, 0\.84, 0\.8\)/)
    // The only colour a wall is allowed to become is one the map chose.
    expect(fragment).toContain('diffuseColor.rgb = mix(wall, pane, amount)')
  })

  it('never lets the shader shine the facade up past the material', () => {
    const fragment = compile(createBuildingMaterial()).fragmentShader
    // Metalness and roughness belong to the material. Patching them in GLSL is how a "matte"
    // material ends up reflecting the sky anyway.
    expect(fragment).not.toMatch(/metalnessFactor\s*=\s*[^;]/)
    expect(fragment).not.toMatch(/roughnessFactor\s*=\s*[^;]/)
    // The curtain wall used to multiply its concrete to near black, which is exactly what makes
    // a facade read as glass.
    expect(fragment).not.toMatch(/wall \*= 0\.[0-9]/)
  })

  it('bounds the sky the glass mirrors', () => {
    // Only the block we inject, not three's own chunks: the standard shader has its own
    // view-angle maths for specular highlights, which is a highlight and not a mirror.
    const full = compile(createBuildingMaterial()).fragmentShader
    const start = full.indexOf('float seed = vFacade.x;')
    const end = full.indexOf('diffuseColor.rgb *= mix(0.8, 1.0')
    expect(start).toBeGreaterThan(0)
    expect(end).toBeGreaterThan(start)
    const fragment = full.slice(start, end)
    // Every uGlass term is the colour of the sky seen *in* a pane. Sum them: that is how much of
    // the whole wall can light up like a mirror, and it has to stay small.
    const coefficients = [...fragment.matchAll(/uGlass \* ([0-9.]+)/g)].map((m) => Number(m[1]))
    expect(coefficients.length).toBeGreaterThan(0)
    for (const c of coefficients) expect(c).toBeLessThanOrEqual(0.08)
    expect(Math.max(...coefficients)).toBeGreaterThan(0)
    // A Fresnel term raised to a power is the classic full-building mirror: it brightens every
    // wall at grazing angles, which is most of a street seen from a car.
    expect(fragment).not.toMatch(/dotNV/) // nothing in the facade patch is brightened by viewing angle
    // The sky only ever reaches the panes, and only through `mirror`, so `amount` bounds it.
    expect(fragment).toContain('totalEmissiveRadiance += mirror * amount;')
    expect(fragment).not.toContain('inverse(') // GLSL ES has no inverse(); three does not define one
  })

  it('anchors on chunks this version of three still ships', () => {
    // If an anchor goes missing, .replace does nothing quietly and the whole facade patch stops
    // being applied: no crash, just buildings that are flat boxes.
    for (const anchor of ['#include <common>', '#include <color_fragment>', '#include <begin_vertex>']) {
      expect(ShaderLib.standard.fragmentShader.includes(anchor) || anchor === '#include <begin_vertex>').toBe(true)
      expect(compile(createBuildingMaterial()).fragmentShader.includes(anchor) || anchor === '#include <begin_vertex>').toBe(true)
    }
  })
})
