import { describe, expect, it } from 'vitest'
import { loadBakedZone } from '../../testing/zoneFixture'
import { ZoneIndex } from '../zone/zoneIndex'
import { DRIVABLE, TREE_KINDS } from '../zone/format'
import { KICC_PERIMETER } from '../kiccPerimeter'
import { PAVEMENT } from './ground'
import {
  TREE_CHUNK,
  TREE_STRIDE,
  TREE_STYLE,
  buildTreeChunks,
  buildTreeMesh,
  packTrees,
  scatterTrees,
  styleOfKind,
  treeGust,
  treeStyle,
  trunkRadius,
} from './trees'

/** A packed array of one tree of each style, so a test can look at them individually. */
function one(style: number, height = 12, radius = 5) {
  return new Float32Array([
    0,
    0,
    height,
    radius,
    0.2,
    0.5,
    0.15,
    0,
    style,
    1234,
    // A size of 1 for both, so a test that changes one thing changes only that thing.
    1,
    // A second tree, so `first`/`last` slicing has something to exclude.
    100,
    100,
    height,
    radius,
    0.2,
    0.5,
    0.15,
    0,
    style,
    9999,
    1,
  ])
}

/** `one`, with one packed field replaced: for comparing two otherwise identical trees. */
function field(values: Float32Array, index: number, value: number): Float32Array {
  const copy = values.slice()
  copy[index] = value
  return copy
}

/** The highest point of a mesh's leaves, and how far they spread from the tree's own axis. */
function extent(positions: Float32Array): { top: number; spread: number } {
  let top = 0
  let spread = 0
  for (let i = 0; i < positions.length; i += 3) {
    // Only the first tree: the second one in `one` sits at x, z = 100.
    if (positions[i] > 50) continue
    top = Math.max(top, positions[i + 1])
    spread = Math.max(spread, Math.hypot(positions[i], positions[i + 2]))
  }
  return { top, spread }
}

describe('tree layout', () => {
  const zone = loadBakedZone()
  const trees = scatterTrees(zone)
  const count = trees.length / TREE_STRIDE

  it('packs eleven floats per tree, and plants the whole CBD', () => {
    expect(trees.length % TREE_STRIDE).toBe(0)
    expect(count).toBeGreaterThan(500)
  })

  it('mixes four kinds of tree, and mostly broad ones', () => {
    const styles = new Map<number, number>()
    for (let i = 0; i < count; i++) {
      const style = trees[i * TREE_STRIDE + 8]
      styles.set(style, (styles.get(style) ?? 0) + 1)
    }
    for (const style of Object.values(TREE_STYLE)) expect(styles.get(style)).toBeTruthy()
    // Avenue trees are mostly broad and round, not palms.
    expect(styles.get(TREE_STYLE.round)!).toBeGreaterThan(styles.get(TREE_STYLE.palm)!)
    expect(styles.get(TREE_STYLE.palm)!).toBeGreaterThan(20)
  })

  it('keeps one baked kind per tree, so the map can name a species', () => {
    // The bake used to keep only x/z and silently drop every tag. A tree without a kind is
    // `unknown`, which is honest, but the array must stay parallel or the two drift apart.
    if (!zone.treeKinds) return
    // One kind per *mapped* tree (a flat [x, z] pair), not per scattered tree: parks are
    // filled in at load time and have no OSM node behind them.
    expect(zone.treeKinds.length).toBe(zone.trees.length / 2)
    for (const kind of zone.treeKinds) expect(Object.values(TREE_KINDS)).toContain(kind)
    // This extract has almost no species tags, so most mapped trees must stay unknown
    // rather than being guessed at from a hash.
    const known = zone.treeKinds.filter((k) => k !== TREE_KINDS.unknown).length
    expect(known).toBeGreaterThan(0)
    expect(known).toBeLessThan(zone.treeKinds.length * 0.5)
  })

  it('maps a real map tag to a shape, and falls back to the seed when unrecorded', () => {
    expect(styleOfKind(TREE_KINDS.broadleaved, 1)).toBe(TREE_STYLE.round)
    expect(styleOfKind(TREE_KINDS.evergreen, 1)).toBe(TREE_STYLE.acacia)
    expect(styleOfKind(TREE_KINDS.palm, 1)).toBe(TREE_STYLE.palm)
    expect(styleOfKind(TREE_KINDS.conifer, 1)).toBe(TREE_STYLE.columnar)
    // Unknown must not be invented: it is exactly the hash the trees already used.
    for (const seed of [1, 77, 4096, 123456]) {
      expect(styleOfKind(TREE_KINDS.unknown, seed)).toBe(treeStyle(seed))
    }
  })

  it('gives each tree a real height, canopy and seed', () => {
    for (let i = 0; i < count; i += 97) {
      const o = i * TREE_STRIDE
      expect(trees[o + 2]).toBeGreaterThan(5)
      expect(trees[o + 2]).toBeLessThan(30)
      expect(trees[o + 3]).toBeGreaterThan(0.4)
      expect(trees[o + 9]).not.toBe(0)
    }
  })

  it('is deterministic: the same zone plants the same trees', () => {
    expect(scatterTrees(zone)).toEqual(trees)
  })

  it('picks a style from the seed alone, so a tree never changes shape', () => {
    expect(treeStyle(1)).toBe(treeStyle(1))
    const seen = new Set<number>()
    for (let seed = 0; seed < 400; seed++) seen.add(treeStyle(seed))
    expect(seen.size).toBe(4)
  })

  it('gives a taller tree a thicker trunk', () => {
    expect(trunkRadius(20)).toBeGreaterThan(trunkRadius(8))
  })

  it('bakes a bearing, a size and a gust phase into every tree', () => {
    // Index 7 is the yaw and index 10 how big the tree is drawn; the phase comes from the
    // seed at index 9. None of them is stored anywhere else, because a chunk of trees is
    // merged into one mesh with one matrix, and that is the whole point of baking them.
    const yaw = new Set<number>()
    const sizes = new Set<number>()
    for (let i = 0; i < count; i++) {
      const o = i * TREE_STRIDE
      yaw.add(trees[o + 7])
      const size = trees[o + 10]
      sizes.add(size)
      expect(size).toBeGreaterThanOrEqual(0.9)
      expect(size).toBeLessThanOrEqual(1.1)
      expect(treeGust(trees[o + 9])).toBeGreaterThanOrEqual(0)
      expect(treeGust(trees[o + 9])).toBeLessThan(Math.PI * 2)
    }
    // A thousand trees do not share a bearing, a size, or a moment to start moving.
    expect(yaw.size).toBeGreaterThan(100)
    expect(sizes.size).toBeGreaterThan(100)
    // And the size is not secretly the shape: cypress and palm are not all the runts.
    const columnarSizes = new Set<number>()
    for (let i = 0; i < count; i++)
      if (trees[i * TREE_STRIDE + 8] === TREE_STYLE.columnar)
        columnarSizes.add(trees[i * TREE_STRIDE + 10])
    expect(columnarSizes.size).toBeGreaterThan(100)
  })

  it('gives every tree its own moment to start moving', () => {
    // The phase is a function of the seed alone, so it survives a reload, and two different
    // seeds do not start a gust together.
    expect(treeGust(7)).toBe(treeGust(7))
    const phases = new Set<number>()
    for (let seed = 0; seed < 500; seed++) phases.add(treeGust(seed))
    expect(phases.size).toBe(500)
  })
})

describe('tree geometry', () => {
  it('builds wood and leaves for every style, with nothing empty or broken', () => {
    for (const style of Object.values(TREE_STYLE)) {
      const meshes = buildTreeMesh(one(style))
      for (const mesh of [meshes.wood, meshes.leaves]) {
        expect(mesh.indices.length).toBeGreaterThan(0)
        expect(mesh.indices.length % 3).toBe(0)
        // Every vertex has a position, a normal and a colour.
        expect(mesh.positions.length).toBe(mesh.normals.length)
        expect(mesh.positions.length).toBe(mesh.colors.length)
        expect(mesh.positions.length % 3).toBe(0)
        // And every index points at a real vertex.
        const vertices = mesh.positions.length / 3
        for (const index of mesh.indices) expect(index).toBeLessThan(vertices)
      }
    }
  })

  it('keeps a round tree inside its own footprint and height', () => {
    const meshes = buildTreeMesh(one(TREE_STYLE.round, 12, 5))
    const { positions } = meshes.leaves
    let maxRadius = 0
    let maxY = 0
    for (let i = 0; i < positions.length; i += 3) {
      // Only the first tree in the array: the second sits at x, z = 100.
      if (positions[i] > 50) continue
      maxRadius = Math.max(maxRadius, Math.hypot(positions[i], positions[i + 2]))
      maxY = Math.max(maxY, positions[i + 1])
    }
    // A 12 m tree with a 5 m canopy: the leaves reach most of the way out, and
    // overshoot the trunk a little without becoming a different tree.
    expect(maxRadius).toBeGreaterThan(2)
    expect(maxRadius).toBeLessThan(5 * 1.35)
    expect(maxY).toBeGreaterThan(9)
    expect(maxY).toBeLessThan(14)
  })

  it('makes the leaves lighter on top than underneath, so the canopy has volume', () => {
    const { positions, colors } = buildTreeMesh(one(TREE_STYLE.round, 12, 5)).leaves
    // Compare thirds of the canopy's own height span. Absolute y bands break the moment the
    // canopy is lifted or flattened, which is a shape change, not a shading regression.
    let low = Infinity
    let high = -Infinity
    for (let i = 1; i < positions.length; i += 3) {
      low = Math.min(low, positions[i])
      high = Math.max(high, positions[i])
    }
    expect(high).toBeGreaterThan(low)
    const band = [0, 0, 0]
    const count = [0, 0, 0]
    for (let i = 0; i < positions.length; i += 3) {
      const third = Math.min(2, Math.floor(((positions[i + 1] - low) / (high - low)) * 3))
      band[third] += colors[i] * 0.2126 + colors[i + 1] * 0.7152 + colors[i + 2] * 0.0722
      count[third]++
    }
    expect(count[0]).toBeGreaterThan(0)
    expect(count[2]).toBeGreaterThan(0)
    const mean = band.map((sum, k) => sum / count[k])
    expect(mean[2]).toBeGreaterThan(mean[0])
    expect(mean[1]).toBeGreaterThan(mean[0])
  })

  it('builds each kind differently: a palm is tall and thin, an acacia is flat', () => {
    const spread = (style: number) => {
      const { positions } = buildTreeMesh(one(style, 12, 5)).leaves
      let width = 0
      let height = 0
      for (let i = 0; i < positions.length; i += 3) {
        if (positions[i] > 50) continue
        width = Math.max(width, Math.hypot(positions[i], positions[i + 2]))
        height = Math.max(height, positions[i + 1])
      }
      return width / height
    }
    // A columnar cypress is a spire; an acacia spreads out under its umbrella.
    expect(spread(TREE_STYLE.columnar)).toBeLessThan(spread(TREE_STYLE.acacia))
    expect(spread(TREE_STYLE.round)).toBeLessThan(spread(TREE_STYLE.acacia))
  })

  it('roots the trunks below ground and never leaves foliage underground', () => {
    for (const style of Object.values(TREE_STYLE)) {
      const meshes = buildTreeMesh(one(style))
      let woodBottom = Infinity
      let leavesBottom = Infinity
      for (let i = 1; i < meshes.wood.positions.length; i += 3)
        woodBottom = Math.min(woodBottom, meshes.wood.positions[i])
      for (let i = 1; i < meshes.leaves.positions.length; i += 3)
        leavesBottom = Math.min(leavesBottom, meshes.leaves.positions[i])
      // Trunks start below ground so there is no gap at the base.
      expect(woodBottom).toBeLessThan(0)
      // Leaves may come close to the ground (a cypress's do), but never through it.
      expect(leavesBottom).toBeGreaterThan(-0.2)
    }
  })

  it('lifts the canopy of a broad tree clear of the pavement', () => {
    // A round tree's leaves start well up the trunk: you can walk under it.
    for (const style of [TREE_STYLE.round, TREE_STYLE.acacia, TREE_STYLE.palm]) {
      const meshes = buildTreeMesh(one(style))
      let leavesBottom = Infinity
      for (let i = 1; i < meshes.leaves.positions.length; i += 3)
        leavesBottom = Math.min(leavesBottom, meshes.leaves.positions[i])
      expect(leavesBottom).toBeGreaterThan(2)
    }
  })

  it("bakes a tree's yaw into its vertices, since a chunk has only one matrix", () => {
    const straight = buildTreeMesh(one(TREE_STYLE.round)).leaves.positions
    const turned = buildTreeMesh(field(one(TREE_STYLE.round), 7, Math.PI / 2)).leaves.positions
    expect(turned.length).toBe(straight.length)
    // Turning the tree a quarter turn should move each vertex a quarter turn about its own
    // foot, which is at the origin here. Undoing the turn must give the first mesh back.
    for (let i = 0; i < straight.length; i += 3) {
      // Only the first tree was turned; the second is a control.
      if (straight[i] > 50) continue
      expect(turned[i]).toBeGreaterThan(-1e3)
      expect(straight[i]).toBeCloseTo(turned[i + 2], 3)
      expect(straight[i + 2]).toBeCloseTo(-turned[i], 3)
      // A yaw cannot change a height, and the trunk must stay planted where it was put.
      expect(straight[i + 1]).toBeCloseTo(turned[i + 1], 3)
    }
  })

  it("bakes a tree's size into its vertices, so a street is not one height", () => {
    const full = buildTreeMesh(one(TREE_STYLE.round), 0, 1).leaves
    const dwarf = buildTreeMesh(field(one(TREE_STYLE.round), 10, 0.82), 0, 1).leaves
    const big = extent(full.positions)
    const small = extent(dwarf.positions)
    expect(small.top).toBeLessThan(big.top)
    expect(small.spread).toBeLessThan(big.spread)
    // Uniformly, or the tree is a different shape rather than a smaller one: the canopy
    // shrinks by exactly the same factor as the height.
    expect(big.top / small.top).toBeCloseTo(1 / 0.82, 2)
    expect(big.spread / small.spread).toBeCloseTo(1 / 0.82, 2)
    // The trunk shrinks with it, and stays rooted below the ground.
    const wood = buildTreeMesh(one(TREE_STYLE.round), 0, 1).wood.positions
    const woodSmall = buildTreeMesh(field(one(TREE_STYLE.round), 10, 0.82), 0, 1).wood.positions
    expect(extent(wood).top).toBeGreaterThan(extent(woodSmall).top)
    let lowest = Infinity
    let lowestSmall = Infinity
    for (let i = 1; i < wood.length; i += 3) lowest = Math.min(lowest, wood[i])
    for (let i = 1; i < woodSmall.length; i += 3) lowestSmall = Math.min(lowestSmall, woodSmall[i])
    expect(lowest).toBeLessThan(0)
    expect(lowestSmall).toBeLessThan(0)
    expect(lowestSmall).toBeGreaterThan(lowest)
  })

  it('gives each tree its own gust, so a 400 m block does not sway as one sheet', () => {
    // One tree: every leaf vertex shares its phase, or the canopy would tear itself apart
    // as it moved, blob by blob.
    const single = buildTreeMesh(one(TREE_STYLE.round), 0, 1).leaves
    expect(single.sway.length).toBe(single.positions.length / 3)
    expect(new Set(single.sway).size).toBe(1)
    expect(single.sway[0]).toBeCloseTo(treeGust(1234), 4)
    // Two trees 100 m apart -- the pair packed in `one` -- and the mesh carries two phases,
    // which is what stops the whole block moving on one beat.
    const pair = [...new Set(buildTreeMesh(one(TREE_STYLE.round)).leaves.sway)]
    expect(pair).toHaveLength(2)
    // Float32 storage, so compare loosely rather than against the exact double.
    for (const seed of [1234, 9999])
      expect(pair.some((phase) => Math.abs(phase - treeGust(seed)) < 1e-5)).toBe(true)
    // And the bark knows its phase too, so the same array can drive a trunk later.
    expect(new Set(buildTreeMesh(one(TREE_STYLE.round), 0, 1).wood.sway).size).toBe(1)
  })

  it('builds only the trees it is asked for', () => {
    const all = buildTreeMesh(one(TREE_STYLE.round))
    const firstOnly = buildTreeMesh(one(TREE_STYLE.round), 0, 1)
    expect(firstOnly.leaves.positions.length).toBeLessThan(all.leaves.positions.length)
    // The second tree sits at x = 100, so it must not appear in the first-only mesh.
    for (let i = 0; i < firstOnly.leaves.positions.length; i += 3)
      expect(firstOnly.leaves.positions[i]).toBeLessThan(50)
  })
})

describe('tree chunks', () => {
  const zone = loadBakedZone()
  const trees = scatterTrees(zone)

  it('groups trees into 400 m squares, losing none of them', () => {
    const chunks = buildTreeChunks(trees)
    expect(chunks.length).toBeGreaterThan(1)
    const total = chunks.reduce((sum, chunk) => sum + chunk.trees, 0)
    expect(total).toBe(trees.length / TREE_STRIDE)
  })

  it('puts every tree in the chunk its own coordinates belong to', () => {
    const chunks = buildTreeChunks(trees)
    for (const chunk of chunks) {
      for (let i = 0; i < chunk.wood.positions.length; i += 3) {
        const x = chunk.wood.positions[i]
        const z = chunk.wood.positions[i + 2]
        // Wood starts a little below ground and can lean, so allow a few metres of slack.
        expect(Math.floor(x / TREE_CHUNK)).toBeGreaterThanOrEqual(chunk.cx - 1)
        expect(Math.floor(x / TREE_CHUNK)).toBeLessThanOrEqual(chunk.cx + 1)
        expect(Math.floor(z / TREE_CHUNK)).toBeGreaterThanOrEqual(chunk.cz - 1)
        expect(Math.floor(z / TREE_CHUNK)).toBeLessThanOrEqual(chunk.cz + 1)
      }
    }
  })

  it('packs a subset out without disturbing its contents', () => {
    const indices = [3, 1, 7]
    const packed = packTrees(trees, indices)
    expect(packed.length).toBe(indices.length * TREE_STRIDE)
    indices.forEach((index, i) => {
      for (let f = 0; f < TREE_STRIDE; f++)
        expect(packed[i * TREE_STRIDE + f]).toBe(trees[index * TREE_STRIDE + f])
    })
  })
})

describe('trees that the map puts in the road', () => {
  const zone = loadBakedZone()
  const index = new ZoneIndex(zone)
  const trees = scatterTrees(zone)

  it('never plants a trunk in a carriageway or inside a building', () => {
    // The map has 271 individually mapped trees. A handful of their nodes sit in the middle
    // of the street beside them, and one inside a building -- a trunk growing out of a
    // traffic lane reads as a bug in the game, not in the map. Scattered park trees were
    // already checked against both; the mapped ones were only checked against each other.
    let standing = 0
    for (let i = 0; i < trees.length; i += TREE_STRIDE) {
      const x = trees[i]
      const z = trees[i + 1]
      standing++
      expect(index.buildingAt(x, z), `a tree at ${x}, ${z}`).toBeUndefined()
      index.roadsNear(x, z, 1, ({ ax, az, bx, bz, road }) => {
        if (!DRIVABLE[road.k] || road.e) return
        const dx = bx - ax
        const dz = bz - az
        const lengthSq = dx * dx + dz * dz
        const t = lengthSq
          ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq))
          : 0
        const distance = Math.hypot(x - (ax + dx * t), z - (az + dz * t))
        expect(distance, `a tree at ${x}, ${z}`).toBeGreaterThanOrEqual(road.w / 2)
      })
    }
    // Still a full avenue's worth of trees: this rejects a few, it does not clear the map.
    expect(standing).toBeGreaterThan(2200)
  })
})

describe('the avenues the county plants itself', () => {
  const zone = loadBakedZone()
  const index = new ZoneIndex(zone)
  const trees = scatterTrees(zone)
  const count = trees.length / TREE_STRIDE

  /** How far a point is from a road polyline, in metres. */
  const along = (x: number, z: number, road: (typeof zone.roads)[number]) => {
    let best = Infinity
    const q = zone.q
    for (let i = 0; i + 3 < road.p.length; i += 2) {
      const ax = road.p[i]! / q, az = road.p[i + 1]! / q
      const bx = road.p[i + 2]! / q, bz = road.p[i + 3]! / q
      const dx = bx - ax, dz = bz - az
      const lengthSq = dx * dx + dz * dz
      const t = lengthSq ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq)) : 0
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)))
    }
    return best
  }

  /** Trees standing in the paving band of a street wide enough to have one. */
  const vergeTrees = () => {
    const found: { x: number; z: number; style: number; road: (typeof zone.roads)[number] }[] = []
    for (let i = 0; i < count; i++) {
      const o = i * TREE_STRIDE
      const x = trees[o]!, z = trees[o + 1]!, style = trees[o + 8]!
      let verge: (typeof zone.roads)[number] | undefined
      index.roadsNear(x, z, 6, ({ road }) => {
        const paving = PAVEMENT[road.k]
        if (!paving || road.lk || !road.n) return
        const distance = along(x, z, road)
        if (distance >= road.w / 2 && distance <= road.w / 2 + paving + 0.8) verge = road
      })
      if (verge) found.push({ x, z, style, road: verge })
    }
    return found
  }
  const onVerge = vergeTrees()

  it('plants the mapped verges, where the map only had a handful of nodes', () => {
    // OpenStreetMap tags 271 trees for the whole CBD, almost none of them on the avenues the
    // city actually plants. Verge trees are what turns a bare paved street into a lined one, so
    // there has to be enough of them to see: hundreds, spread over dozens of streets.
    expect(onVerge.length).toBeGreaterThan(300)
    expect(new Set(onVerge.map((tree) => tree.road.n)).size).toBeGreaterThan(20)
  })

  it('puts a tree roughly every twenty-odd metres down the longest avenue', () => {
    const byRoad = new Map<string, number>()
    for (const tree of onVerge) byRoad.set(tree.road.n!, (byRoad.get(tree.road.n!) ?? 0) + 1)
    const busiest = [...byRoad.entries()].sort((a, b) => b[1] - a[1])[0]
    expect(busiest, 'no avenue was planted at all').toBeTruthy()
    const road = zone.roads.find((candidate) => candidate.n === busiest[0])!
    const q = zone.q
    let length = 0
    for (let i = 0; i + 3 < road.p.length; i += 2)
      length += Math.hypot(road.p[i + 2]! - road.p[i], road.p[i + 3]! - road.p[i + 1]) / q
    // Both sides count, so one tree every 30 m of street is the loosest reading of "a line of
    // trees"; the planter aims for 22–28 m per side and loses some to walls and junctions.
    expect(busiest[1]).toBeGreaterThanOrEqual(length / 30)
  })

  it('gives an untagged verge tree a full crown, and leaves a wood alone', () => {
    // Species code 0 means the map never said. On a verge that is not a licence for a small
    // generic blob: Nairobi lines its streets with jacarandas and fever trees, and those are the
    // two crowns an unknown verge tree gets. In a park, a mixed population is the honest answer.
    for (let seed = 1; seed < 200; seed++) {
      const onVergeStyle = styleOfKind(TREE_KINDS.unknown, seed, true)
      expect([TREE_STYLE.jacaranda, TREE_STYLE.acacia], `verge tree ${seed}`).toContain(onVergeStyle)
    }
    const inParks = Array.from({ length: 200 }, (_, seed) => styleOfKind(TREE_KINDS.unknown, seed + 1))
    expect(inParks.filter((style) => style === TREE_STYLE.round).length).toBeGreaterThan(40)
    expect(inParks).not.toContain(TREE_STYLE.jacaranda)
  })

  it('makes the purple majority on those verges, because that is what the avenue is', () => {
    const jacarandas = onVerge.filter((tree) => tree.style === TREE_STYLE.jacaranda).length
    const acacias = onVerge.filter((tree) => tree.style === TREE_STYLE.acacia).length
    // The exceptions are trees the map *did* classify — a tagged palm on a verge stays a palm.
    expect((jacarandas + acacias) / onVerge.length).toBeGreaterThan(0.9)
    expect(jacarandas).toBeGreaterThan(acacias)
    // October and November is jacaranda season, and the CBD should be able to show it.
    expect(jacarandas).toBeGreaterThan(150)
  })

  it('greens the KICC plaza, which the map left almost bare', () => {
    let around = 0
    for (let i = 0; i < count; i++) {
      const o = i * TREE_STRIDE
      const distance = Math.hypot(trees[o]! - KICC_PERIMETER.x, trees[o + 1]! - KICC_PERIMETER.z)
      if (distance >= KICC_PERIMETER.inner - 2 && distance <= KICC_PERIMETER.outer + 2) around++
    }
    expect(around).toBeGreaterThan(20)
  })

  it('plants the same city every time it is asked', () => {
    // Every candidate is hashed, never random: two loads must not disagree about where the
    // trees are, or a screenshot and a save of the same street would not match.
    const again = scatterTrees(zone)
    expect(Array.from(again)).toEqual(Array.from(trees))
  })
})
