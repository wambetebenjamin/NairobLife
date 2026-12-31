/**
 * The GLSL the foliage and wet-road materials inject has to be valid shader source.
 *
 * There is no GPU in CI, and a shader that fails to compile does not throw: three logs to
 * the console and draws nothing. That is exactly the bug this file exists to catch — a
 * sway built on `inverse(modelMatrix)` compiled nowhere, because **GLSL ES has no
 * `inverse()`** and neither three.js nor three's shader chunks define one. The material
 * looked fine, the tests were green, and the trees would simply not have been drawn.
 *
 * So these tests do not try to run a shader; they check the rules a shader is built
 * against:
 *
 *  1. three has no `inverse()` (asserted against the installed three, not remembered);
 *  2. the injected code does not call anything that does not exist;
 *  3. it is injected at a point where the names it uses are actually in scope;
 *  4. every shader still contains the anchors the patch relies on, so a future three
 *     cannot silently make the patch a no-op.
 */
import { ShaderChunk, ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import { buildTreeMesh, TREE_STRIDE, TREE_STYLE } from '../geometry/trees'
import { createFoliageMaterial, swayAt } from './foliageMaterial'
import { createDecalMaterial, createStructureMaterial } from './groundMaterials'

/** Read a material's patched shaders the way three's renderer would. */
function compile(material: { onBeforeCompile: unknown }) {
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: ShaderLib.lambert.vertexShader,
    fragmentShader: ShaderLib.lambert.fragmentShader,
  }
  ;(material.onBeforeCompile as (s: typeof shader, r: unknown) => void)(shader, undefined)
  return shader
}

/**
 * Two identical trees, 100 m apart, packed the way `scatterTrees` packs them: x, z, height,
 * canopy, colour, yaw, style, seed, size. Enough to show that a mesh carries two gusts.
 */
function pair(): Float32Array {
  const tree = (x: number, z: number, yaw: number, seed: number) => [
    x,
    z,
    12,
    5,
    0.2,
    0.5,
    0.15,
    yaw,
    TREE_STYLE.round,
    seed,
    1,
  ]
  expect(TREE_STRIDE).toBe(11)
  return new Float32Array([...tree(0, 0, 0.4, 1234), ...tree(100, 100, 2.1, 9999)])
}

/** The GLSL our materials inject: everything that did not come from three. */
function injected(original: string, patched: string): string {
  const extra: string[] = []
  for (const line of patched.split('\n')) {
    if (!original.includes(line)) extra.push(line)
  }
  return extra.join('\n')
}

describe('the GLSL we inject', () => {
  it('does not call inverse(), because GLSL ES does not have one', () => {
    // Prove the premise against the installed three rather than trusting memory.
    const everything = Object.values(ShaderChunk).join('\n')
    expect(everything).not.toContain('inverse(')
    for (const material of [
      createFoliageMaterial(),
      createFoliageMaterial({ sway: false }),
      createDecalMaterial(),
      createStructureMaterial(),
    ]) {
      const shader = compile(material)
      expect(shader.vertexShader).not.toContain('inverse(')
      expect(shader.fragmentShader).not.toContain('inverse(')
    }
  })

  it('only shadows names three has already declared, and nothing else', () => {
    const shader = compile(createFoliageMaterial())
    const ours = injected(ShaderLib.lambert.vertexShader, shader.vertexShader)
    // The sway runs after three's `begin_vertex`, where `transformed` and `position` exist,
    // and it may only use those, its own uniforms, and the varyings it declares itself.
    // Comments are prose, not code: strip them before looking at identifiers.
    const code = ours.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    const names = new Set<string>()
    for (const match of code.matchAll(/\b([a-zA-Z_]\w*)\b/g)) names.add(match[1])
    const allowed = new Set([
      // three's own names, all declared by the time begin_vertex has run
      'transformed',
      'position',
      'objectNormal',
      'normalMatrix',
      'modelMatrix',
      // our uniforms and varyings
      'uTime',
      'uWind',
      'uWindAngle',
      'vFoliageWorld',
      'vFoliageEye',
      // the per-tree gust phase, baked into the mesh by geometry/trees.ts
      'aSway',
      // our locals
      'world',
      'phase',
      'rate',
      'height',
      'gust',
      'lean',
      // keywords and builtins
      'vec',
      'vec3',
      'vec4',
      'float',
      'max',
      'min',
      'sin',
      'cos',
      'normalize',
      'fract',
      'attribute',
      'uniform',
      'varying',
      'glsl',
      'if',
      'GLSL',
    ])
    // Swizzles (`.xyz`, `.x`) are not identifiers in their own right.
    const swizzles = new Set(['x', 'y', 'z', 'w', 'xy', 'xz', 'yz', 'xyz'])
    const unknown = [...names].filter(
      (name) => !allowed.has(name) && !swizzles.has(name) && !/^\d/.test(name),
    )
    expect(unknown).toEqual([])
  })

  it('takes each gust from the tree it belongs to, not from the mesh', () => {
    // The bug this catches: a chunk of trees is one merged mesh standing at the origin, so
    // every tree in it shares a model matrix. Reading a phase out of that matrix is what made
    // a 400 m block of forest sway in lockstep, and it is back the moment someone "restores"
    // it as a cheaper attribute-free version.
    const shader = compile(createFoliageMaterial())
    expect(shader.vertexShader).toContain('attribute float aSway;')
    expect(shader.vertexShader).toContain('float phase = aSway;')
    expect(shader.vertexShader).not.toMatch(/float phase = modelMatrix/)
    // Declared where three will still honour it: an `attribute` inside a block is illegal, so
    // it has to be in the pars at the top of the shader, not in the sway itself.
    const pars = shader.vertexShader.indexOf('attribute float aSway;')
    const sway = shader.vertexShader.indexOf('float phase = aSway;')
    expect(pars).toBeLessThan(sway)
    expect(shader.vertexShader.slice(0, pars)).not.toContain('vFoliageEye =')
  })

  it('leans two trees apart once their phases differ', () => {
    // The mirrored maths, not the GLSL: there is no GPU in CI, so this is how the sway is
    // checked to actually produce different numbers for different trees.
    const still = swayAt(3.2, 0.6, 2.1, 0, 8)
    const other = swayAt(3.2, 0.6, 2.1, 2.7, 8)
    expect(Math.abs(other.x - still.x) + Math.abs(other.z - still.z)).toBeGreaterThan(1e-4)
    // Nothing at ground level moves, and the lean grows with height: trunks stay put.
    expect(swayAt(3.2, 0.6, 2.1, 2.7, 0).length()).toBe(0)
    expect(swayAt(3.2, 0.6, 2.1, 2.7, 16).length()).toBeGreaterThan(
      swayAt(3.2, 0.6, 2.1, 2.7, 4).length(),
    )
    // A wind of zero is a still day: the phase makes no difference.
    expect(swayAt(3.2, 0, 2.1, 0, 8).distanceTo(swayAt(3.2, 0, 2.1, 2.7, 8))).toBe(0)
    // Every vertex of a chunk carries its own phase, so this is per tree rather than per mesh.
    const mesh = buildTreeMesh(pair())
    expect(new Set(mesh.leaves.sway).size).toBe(2)
    const [first, second] = [...new Set(mesh.leaves.sway)]
    const height = 9
    const apart =
      swayAt(1.9, 1, 2.1, first, height).distanceTo(swayAt(1.9, 1, 2.1, second, height)) > 1e-4
    expect(apart).toBe(true)
  })

  it('is injected after the names it uses are declared', () => {
    // The sway runs at begin_vertex, where `transformed` and `objectNormal` exist.
    const shader = compile(createFoliageMaterial())
    const sway = shader.vertexShader.indexOf('vFoliageEye =')
    expect(sway).toBeGreaterThan(shader.vertexShader.indexOf('#include <begin_vertex>'))
  })

  it('anchors on chunks that still exist in this version of three', () => {
    // If an anchor is missing, `.replace` quietly does nothing and the code is never run:
    // no crash, no error, just a feature that has stopped working.
    const lambert = ShaderLib.lambert
    for (const anchor of ['#include <common>', '#include <begin_vertex>']) {
      expect(lambert.vertexShader).toContain(anchor)
    }
    for (const anchor of [
      '#include <common>',
      '#include <normal_fragment_maps>',
      '#include <color_fragment>',
      '#include <lights_fragment_begin>',
    ]) {
      expect(lambert.fragmentShader).toContain(anchor)
    }
  })

  it('never relies on a uniform three does not declare for this material', () => {
    // This is the exact bug that was here: `cameraPosition` reads like a free variable in
    // a fragment shader, but three only prepends it for some materials. Lambert is not
    // one of them, so the material would not have compiled.
    expect(ShaderLib.lambert.fragmentShader).not.toContain('cameraPosition')
    for (const material of [createFoliageMaterial(), createFoliageMaterial({ sway: false })]) {
      const shader = compile(material)
      const ours = injected(ShaderLib.lambert.fragmentShader, shader.fragmentShader)
      expect(ours).not.toContain('cameraPosition')
      expect(ours).not.toContain('geometryNormal')
    }
  })

  it('writes the wet sheen into the colour before lighting, not after', () => {
    // The road's wetness is a colour change, so it belongs at color_fragment. Injected
    // after the lighting it would be over-brightened by the sun and look like paint.
    // `catchHeadlights` expands the lighting chunk in place, so the anchor is gone by the
    // time this runs: compare against the chunk's own body instead.
    const shader = compile(createDecalMaterial())
    const wet = shader.fragmentShader.indexOf('uWetness * uWetness')
    const shade = shader.fragmentShader.indexOf('diffuseColor.rgb *= 1.0 - 0.32 * uWetness;')
    const lit = shader.fragmentShader.indexOf('getSpotLightInfo(')
    expect(shade).toBeGreaterThan(-1)
    expect(lit).toBeGreaterThan(-1)
    expect(wet).toBe(-1)
    // The sheen is written before the light loops run.
    expect(shade).toBeLessThan(lit)
  })
})
