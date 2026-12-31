import { ShaderChunk, ShaderLib, type MeshLambertMaterial, type MeshStandardMaterial, type ShaderMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import {
  SPOT_LIGHT_LINE,
  catchHeadlights,
  createDecalMaterial,
  createStructureMaterial,
  wetUniforms,
} from './groundMaterials'

describe('catchHeadlights', () => {
  const shader =
    'void main() {\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n}'

  it('still finds the line of three.js it rewrites', () => {
    // If this fails after upgrading three.js, roads will be black in headlights at night:
    // find the new wording of the spot light loop and update SPOT_LIGHT_LINE.
    expect(ShaderChunk.lights_fragment_begin).toContain(SPOT_LIGHT_LINE)
    expect(ShaderChunk.lights_fragment_begin.split(SPOT_LIGHT_LINE)).toHaveLength(2)
  })

  it('swaps the lighting code for a copy that ignores the angle of spot lights', () => {
    const patched = catchHeadlights(shader)
    expect(patched).not.toContain('#include <lights_fragment_begin>')
    expect(patched).toContain('#include <lights_fragment_end>')
    expect(patched.split('directLight.color /= max(')).toHaveLength(2)
    // Only the spot light loop is touched: the sun and other lights keep their shading.
    const at = patched.indexOf('directLight.color /= max(')
    expect(patched.lastIndexOf('NUM_SPOT_LIGHTS', at)).toBeGreaterThan(
      patched.lastIndexOf('NUM_POINT_LIGHTS', at),
    )
    expect(patched.indexOf('NUM_DIR_LIGHTS', at)).toBeGreaterThan(at)
  })

  it('leaves a shader with no lighting alone', () => {
    expect(catchHeadlights('void main() {}')).toBe('void main() {}')
  })
})

describe('wet roads', () => {
  // The shader patches below are strings handed to three.js's own Lambert shader. If a
  // chunk name changes, `.replace` quietly does nothing and the road simply stays dry,
  // which no other test would catch. So check the real chunks the material patches.
  it('finds the chunks it patches, in this version of three.js', () => {
    for (const chunk of [
      ShaderChunk.common,
      ShaderChunk.begin_vertex,
      ShaderChunk.color_fragment,
    ]) {
      expect(chunk).toBeTruthy()
    }
    expect(ShaderLib.lambert.vertexShader).toContain('#include <begin_vertex>')
    expect(ShaderLib.lambert.fragmentShader).toContain('#include <color_fragment>')
  })

  it('shares one wetness uniform between the decals and the flyover decks', () => {
    const decals = createDecalMaterial()
    const structures = createStructureMaterial()
    const decalShader = compile(decals)
    const structureShader = compile(structures)
    expect(decalShader.uniforms.uWetness).toBe(wetUniforms.uWetness)
    expect(structureShader.uniforms.uWetness).toBe(wetUniforms.uWetness)
    // The patch actually landed, rather than silently missing the anchor.
    expect(decalShader.fragmentShader).toContain('uWetness')
    expect(structureShader.fragmentShader).toContain('uWetness')
    expect(decalShader.vertexShader).toContain('vWetView')
  })
})

/**
 * Run a material's `onBeforeCompile` against the shader three.js would actually give it.
 *
 * This matters: `MeshStandardMaterial` is compiled from `ShaderLib.standard`, which is the only
 * one of the two with a `roughnessmap_fragment` chunk. Patch a standard material against lambert
 * in a test and every roughness edit quietly does nothing — the anchor is missing, `.replace`
 * returns the string unchanged, and the test still passes while the road renders wrong.
 */
function compile(material: ShaderMaterial | MeshLambertMaterial | MeshStandardMaterial) {
  const lib = material.type === 'MeshStandardMaterial' ? ShaderLib.standard : ShaderLib.lambert
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: lib.vertexShader,
    fragmentShader: lib.fragmentShader,
  }
  material.onBeforeCompile(shader as never, undefined as never)
  return shader
}

describe('the ground patch compiles', () => {
  // What actually happened: `vWornMask` was used in the tyre-wear code without ever being
  // declared. GLSL has no implicit declarations and no hoisting, so the *entire* ground shader
  // failed to compile and every street in the city disappeared — one undeclared name, no mesh.
  // There is no GPU in CI, so the rules that make a shader compile are checked as source.
  const material = compile(createDecalMaterial())
  const fragment = material.fragmentShader

  it('declares vWornMask before anything assigns to it', () => {
    const declared = fragment.indexOf('float vWornMask')
    const assigned = fragment.indexOf('vWornMask =')
    expect(declared).toBeGreaterThan(-1)
    expect(assigned).toBeGreaterThan(-1)
    expect(declared).toBeLessThan(assigned)
  })

  it('declares it as a plain fragment float, not a varying', () => {
    // The second half of the same crash: `ERROR: 'assign' : l-value required (can't modify a
    // const)`. A `varying` in a fragment shader is an input, read-only; writing to one is illegal,
    // and a shader that declares a mask as a varying and then assigns to it never links.
    expect(fragment).toMatch(/\n\s*float vWornMask(\s*=\s*0\.0)?;/)
    expect(fragment).not.toMatch(/varying\s+\w+\s+vWornMask\b/)
    expect(fragment).not.toMatch(/const\s+float\s+vWornMask\b/)
  })

  it('declares the road and sidewalk masks the same way', () => {
    for (const name of ['vRoadMask', 'vSidewalkMask']) {
      expect(fragment.indexOf(`float ${name}`), name).toBeGreaterThan(-1)
      expect(fragment, name).not.toMatch(new RegExp(`varying\\s+\\w+\\s+${name}\\b`))
    }
  })

  it('reaches the chunks the tyre wear depends on', () => {
    // The anchors, or the wear is painted nowhere: colour patch, roughness patch, both applied.
    expect(fragment).toContain('#include <color_fragment>')
    expect(fragment).toContain('vWornMask = clamp(')
    expect(fragment).toContain('roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.52), vWornMask * 0.85);')
    // The anchor is still there exactly once (our block is inserted after it), and the mask is
    // both written and read: twice, in that order.
    expect(fragment.split('#include <roughnessmap_fragment>').length - 1).toBe(1)
    expect(fragment.indexOf('vWornMask = clamp(')).toBeLessThan(
      fragment.indexOf('vWornMask * 0.85'),
    )
    expect(material.vertexShader).toContain('vPbrWorldUv = transformed.xz * 0.055;')
  })

  it('is compiled under its own program key, not the one the broken shader used', () => {
    // three caches programs by key: leaving the old key in place is how a fixed shader keeps
    // serving a cached failure for everyone who loaded the page before the fix.
    expect((createDecalMaterial() as { customProgramCacheKey(): string }).customProgramCacheKey()).toBe(
      'kanairo-pbr-road-and-cabro-wet-decal-v5',
    )
  })
})
