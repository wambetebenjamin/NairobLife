import { describe, expect, it } from 'vitest'
import { buildBuildingMesh } from './buildings'
import {
  LANDMARKS,
  anniversaryTowers,
  archives,
  clockTower,
  frameOf,
  hilton,
  icea,
  jamiaMosque,
  kencom,
  kicc,
  landmarkFor,
  railwayStation,
  teleposta,
  type LandmarkMesh,
} from './landmarks'

/** Every normal, every index, and the bounds of a mesh. */
function inspect(mesh: LandmarkMesh) {
  let outwards = 0
  let inwards = 0
  let degenerate = 0
  let minY = Infinity
  let maxY = -Infinity
  let far = 0
  const positions = mesh.positions
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [mesh.indices[i] * 3, mesh.indices[i + 1] * 3, mesh.indices[i + 2] * 3]
    const ux = positions[b] - positions[a]
    const uy = positions[b + 1] - positions[a + 1]
    const uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a]
    const vy = positions[c + 1] - positions[a + 1]
    const vz = positions[c + 2] - positions[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    const area = Math.hypot(nx, ny, nz)
    if (area < 1e-9) {
      degenerate++
      continue
    }
    // The vertex normal should agree with the face's own normal: if it disagrees, the
    // triangle is wound inside out and the building is a hole in the world.
    const dot = (nx * mesh.normals[a] + ny * mesh.normals[a + 1] + nz * mesh.normals[a + 2]) / area
    if (dot > 0) outwards++
    else inwards++
  }
  for (let i = 0; i < positions.length; i += 3) {
    minY = Math.min(minY, positions[i + 1])
    maxY = Math.max(maxY, positions[i + 1])
    far = Math.max(far, Math.hypot(positions[i], positions[i + 2]))
  }
  return { outwards, inwards, degenerate, minY, maxY, far }
}

/** A landmark on a plot the size of its mapped footprint. */
const plot = { x: 0, z: 0, radius: 40, height: 105 }

/** The mapped name that identifies each kind of landmark. */
function nameFor(kind: string): string {
  switch (kind) {
    case 'kicc':
      return 'Kenyatta International Convention Centre'
    case 'clockTower':
      return 'Parliament clock tower'
    case 'jamiaMosque':
      return 'Jamia Mosque'
    case 'archives':
      return 'Kenya National Archives'
    case 'kencom':
      return 'KenCom Building'
    case 'hilton':
      return 'Hilton Hotel'
    case 'teleposta':
      return 'Teleposta Towers'
    case 'icea':
      return 'ICEA Building'
    case 'anniversaryTowers':
      return 'Anniversary Towers'
    default:
      return 'Nairobi Central Railway Station'
  }
}

describe('landmark models', () => {
  for (const landmark of LANDMARKS) {
    describe(landmark.kind, () => {
      const mesh = landmark.build(plot)

      it('is a closed, outward-facing mesh', () => {
        const { outwards, inwards, degenerate } = inspect(mesh)
        expect(mesh.indices.length).toBeGreaterThan(0)
        expect(mesh.indices.length % 3).toBe(0)
        expect(outwards).toBeGreaterThan(0)
        // No more than a face or two may be degenerate, and none may be inside out.
        expect(degenerate).toBeLessThan(4)
        expect(inwards).toBe(0)
      })

      it('grounds on the pavement', () => {
        const { minY } = inspect(mesh)
        expect(minY).toBeGreaterThanOrEqual(-0.01)
        expect(minY).toBeLessThan(1)
      })

      it('stands at a believable height for the building it is', () => {
        // Each landmark relates to its mapped height differently: the KICC is the mapped
        // tower and should fill it; the clock tower's mapped 40 m is generous for a clock
        // tower; the mosque's minarets rise well above its mapped 14 m prayer hall. So
        // the check is a range that is plausible for any of them.
        const { maxY } = inspect(mesh)
        expect(maxY).toBeGreaterThan(10)
        expect(maxY).toBeLessThan(plot.height * 1.6)
      })

      it('fits inside its plot, so it does not grow through its neighbours', () => {
        const { far } = inspect(mesh)
        expect(far).toBeGreaterThan(plot.radius * 0.3)
        expect(far).toBeLessThan(plot.radius * 1.25)
      })

      it('has sane attributes: colour and uv for every vertex', () => {
        const count = mesh.positions.length / 3
        expect(mesh.normals.length).toBe(mesh.positions.length)
        expect(mesh.colors.length).toBe(mesh.positions.length)
        expect(mesh.uvs.length).toBe(count * 2)
        expect(mesh.facades.length).toBe(mesh.positions.length)
        for (let i = 0; i < mesh.positions.length; i++) {
          expect(Number.isFinite(mesh.positions[i])).toBe(true)
          expect(mesh.normals[i]).toBeGreaterThanOrEqual(-1.001)
          expect(mesh.normals[i]).toBeLessThanOrEqual(1.001)
        }
        for (const index of mesh.indices) expect(index).toBeLessThan(count)
      })
    })
  }

  it('builds KICC as a round tower on a wider skirt, as it really is', () => {
    // Section the model by height and measure its widest point at each level.
    const mesh = kicc(plot)
    const widthAt = (from: number, to: number) => {
      let far = 0
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const y = mesh.positions[i + 1]
        if (y < from || y > to) continue
        far = Math.max(far, Math.hypot(mesh.positions[i], mesh.positions[i + 2]))
      }
      return far
    }
    // The bands have to contain vertices: a lathe only has vertices on its rings, so a
    // band between two rings measures nothing at all. These are the skirt, the shaft and
    // the spire.
    const skirt = widthAt(0, 6)
    const tower = widthAt(30, 88)
    const crown = widthAt(94, 200)
    // The skirt is the widest thing by far; the tower is less than half of it.
    expect(skirt).toBeGreaterThan(tower * 1.8)
    // And the crown is narrower than the tower.
    expect(crown).toBeLessThan(tower)
  })

  it('builds the clock tower as a square shaft with a roof, not a box', () => {
    const mesh = clockTower({ x: 0, z: 0, radius: 5, height: 40 })
    const { maxY, minY } = inspect(mesh)
    expect(minY).toBeGreaterThanOrEqual(-0.01)
    expect(maxY).toBeGreaterThan(35)
    // A box would have exactly 6 faces; this has a roof, a clock stage and a parapet.
    expect(mesh.indices.length / 3).toBeGreaterThan(40)
  })

  it('builds the Archives as an arcade with a colonnade, not a plain block', () => {
    const mesh = archives({ x: 0, z: 0, radius: 33, height: 7.6 })
    const { maxY } = inspect(mesh)
    // Still a low building: the Archives is two storeys with a deep eave.
    expect(maxY).toBeGreaterThan(7)
    expect(maxY).toBeLessThan(16)
    // And enough triangles for nine bays of piers, columns and openings.
    expect(mesh.indices.length / 3).toBeGreaterThan(300)
  })

  it('turns the Archives colonnade to the long street elevation', () => {
    // The mapped outline is a wedge between two streets, so the model has to be drawn along
    // it rather than squared to the north. The portico is the deep end of the model.
    const ring = [
      -26.5, -17.9, 5.2, -17.9, 26.5, 8.1, 18.4, 17.9, -8.9, 17.9, -26.5, -2.3,
    ]
    const mesh = archives({ x: 0, z: 0, radius: 32, height: 7.6, ring })
    let long = 0
    let deep = 0
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]
      const z = mesh.positions[i + 2]
      long = Math.max(long, Math.abs(x))
      deep = Math.max(deep, Math.abs(z))
    }
    // Model axes come from the outline, so the footprint runs along x and not z.
    expect(long).toBeGreaterThan(deep)
    // The portico and its steps stand out from one long side only.
    let front = 0
    let back = 0
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const y = mesh.positions[i + 1]
      if (y > 6.5) continue
      front = Math.max(front, mesh.positions[i + 2])
      back = Math.max(back, -mesh.positions[i + 2])
    }
    expect(front).toBeGreaterThan(back * 1.05)
  })

  it('keeps a model upright when its plot stands on a bearing', () => {
    // Turning the model to its mapped outline rotates x and z only. One version of this
    // forgot to copy y across, and every landmark on a wedge came out flat on the
    // pavement; the height of the turned model has to match the unturned one.
    const ring = [
      -26.5, -17.9, 5.2, -17.9, 26.5, 8.1, 18.4, 17.9, -8.9, 17.9, -26.5, -2.3,
    ]
    const flat = inspect(archives({ x: 0, z: 0, radius: 33, height: 7.6 }))
    const turned = inspect(archives({ x: 0, z: 0, radius: 33, height: 7.6, ring }))
    expect(turned.maxY).toBeGreaterThan(1)
    expect(turned.minY).toBeGreaterThanOrEqual(-0.01)
    expect(turned.maxY).toBeCloseTo(flat.maxY, 1)
  })

  it('builds Kencom as a banded slab with towers at both ends', () => {
    const mesh = kencom({ x: 0, z: 0, radius: 55, height: 38.2 })
    const { maxY } = inspect(mesh)
    expect(maxY).toBeGreaterThan(40) // the end towers, plus their aerials
    // The slab glazing, piers, podium and rooftop plant are more than a box.
    expect(mesh.indices.length / 3).toBeGreaterThan(500)
  })

  it('builds the Hilton as a round tower on a podium', () => {
    const mesh = hilton({ x: 0, z: 0, radius: 50, height: 14.4 })
    const { maxY } = inspect(mesh)
    // OSM's 14.4 m is the old wing; the model is the 17-storey drum from the reference.
    expect(maxY).toBeGreaterThan(50)
    expect(maxY).toBeLessThan(80)
    // A drum on a wider base, and the drum keeps the same radius all the way up.
    const widthAt = (from: number, to: number) => {
      let far = 0
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const y = mesh.positions[i + 1]
        if (y < from || y > to) continue
        far = Math.max(far, Math.hypot(mesh.positions[i], mesh.positions[i + 2]))
      }
      return far
    }
    expect(widthAt(0, 9)).toBeGreaterThan(widthAt(30, 55) * 1.4)
    expect(widthAt(25, 45)).toBeCloseTo(widthAt(45, 60), 0)
  })

  it('builds Teleposta with a mast, ICEA as a framed grid and Anniversary as three slabs', () => {
    const telepostaMesh = teleposta({ x: 0, z: 0, radius: 40, height: 120 })
    expect(inspect(telepostaMesh).maxY).toBeGreaterThan(130) // the lattice mast above the crown

    const iceaMesh = icea({ x: 0, z: 0, radius: 35, height: 58.6 })
    expect(inspect(iceaMesh).maxY).toBeGreaterThan(58)

    const anniversaryMesh = anniversaryTowers({ x: 0, z: 0, radius: 35, height: 80 })
    expect(inspect(anniversaryMesh).maxY).toBeGreaterThan(80)
    expect(anniversaryMesh.indices.length / 3).toBeGreaterThan(300)
  })

  it('reads a model frame from the mapped outline, and squares a plot with none', () => {
    // A 60 x 20 block lying along the local x axis.
    const ring = [-30, -10, 30, -10, 30, 10, -30, 10]
    const angled = frameOf({ x: 0, z: 0, radius: 32, height: 20, ring })
    expect(Math.max(angled.halfU, angled.halfV)).toBeCloseTo(30, 0)
    expect(Math.min(angled.halfU, angled.halfV)).toBeCloseTo(10, 0)
    // Turn it 45 degrees and the same rectangle comes out, in the new frame.
    const s = Math.SQRT1_2
    const turned = ring.flatMap((_, i) =>
      i % 2 ? [ring[i - 1] * s + ring[i] * s] : [ring[i] * s - ring[i + 1] * s],
    )
    const rotated = frameOf({ x: 0, z: 0, radius: 32, height: 20, ring: turned })
    expect(Math.max(rotated.halfU, rotated.halfV)).toBeCloseTo(30, 0)
    expect(Math.min(rotated.halfU, rotated.halfV)).toBeCloseTo(10, 0)
    // No ring at all: a square plot, which is what the older callers pass.
    const square = frameOf({ x: 0, z: 0, radius: 40, height: 20 })
    expect(square.halfU).toBeCloseTo(40 / Math.SQRT2, 3)
    expect(square.halfV).toBeCloseTo(40 / Math.SQRT2, 3)
    expect(square.yaw).toBe(0)
  })

  it('builds the railway station with a vaulted trainshed', () => {
    const mesh = railwayStation({ x: 0, z: 0, radius: 76, height: 9 })
    const { maxY } = inspect(mesh)
    // The shed rises well above the 9 m block: it is the tallest thing at the station.
    expect(maxY).toBeGreaterThan(12)
  })

  it('builds a vault that is a surface, not a hole', () => {
    // The arch primitive is the one part a lathe could not express: a profile crossing its
    // own axis. A vault is a single skin, so every face must be wound outwards; a second
    // inner skin would double the triangles and z-fight with the first.
    const mesh = railwayStation({ x: 0, z: 0, radius: 76, height: 9 })
    const { outwards, inwards, degenerate } = inspect(mesh)
    expect(degenerate).toBe(0)
    expect(outwards).toBeGreaterThan(0)
    expect(inwards).toBe(0)
  })

  it('builds the mosque with domes and minarets above the hall', () => {
    const mesh = jamiaMosque({ x: 0, z: 0, radius: 53, height: 14 })
    // Two minarets are the tallest part, well above the mapped 14 m wall.
    const { maxY } = inspect(mesh)
    expect(maxY).toBeGreaterThan(20)
  })

  it('fits inside a plot that is a rectangle, measured from its corners', () => {
    // `radius` is the furthest corner of the mapped footprint. A model may be any shape,
    // but nothing may reach outside that, or it grows through the building next door.
    for (const def of LANDMARKS) {
      for (const radius of [5, 12, 33, 77]) {
        const built = landmarkFor(nameFor(def.kind))!
        const mesh = built.build({ x: 0, z: 0, radius, height: def.kind === 'kicc' ? 105 : 20 })
        let far = 0
        for (let i = 0; i < mesh.positions.length; i += 3) {
          far = Math.max(far, Math.hypot(mesh.positions[i], mesh.positions[i + 2]))
        }
        expect(far, `${def.kind} at radius ${radius}`).toBeLessThanOrEqual(radius * 1.001)
      }
    }
  })

  it('recognises a building by its mapped name, and nothing else', () => {
    expect(landmarkFor('Kenyatta International Convention Centre')?.kind).toBe('kicc')
    expect(landmarkFor('PARLIAMENT CLOCK TOWER')?.kind).toBe('clockTower')
    expect(landmarkFor('Jamia Mosque')?.kind).toBe('jamiaMosque')
    expect(landmarkFor('Jamia Shopping Mall')).toBeUndefined()
    expect(landmarkFor('Kenya Parliament Buildings')).toBeUndefined()
    expect(landmarkFor('Times Tower')).toBeUndefined() // handled by bake overrides, not a mesh
    expect(landmarkFor('KenCom Building')?.kind).toBe('kencom')
    expect(landmarkFor('Hilton Hotel')?.kind).toBe('hilton')
    expect(landmarkFor('Teleposta Towers')?.kind).toBe('teleposta')
    expect(landmarkFor('ICEA Building')?.kind).toBe('icea')
    expect(landmarkFor('Anniversary Towers')?.kind).toBe('anniversaryTowers')
    // Stage names in the zone data must not become buildings, and ICEA is not IECA.
    expect(landmarkFor('Kencom Stage')).toBeUndefined()
    expect(landmarkFor('Hilton bus stage')).toBeUndefined()
    expect(landmarkFor('IECA Building')).toBeUndefined()
    expect(landmarkFor(undefined)).toBeUndefined()
    expect(landmarkFor('')).toBeUndefined()
  })
})

describe('landmarks in the city mesh', () => {
  it('replaces the mapped footprint instead of drawing the landmark twice', () => {
    // Two identical plots, one named as the KICC and one not. The named one must be built
    // by hand; if it were also extruded there would be a plain tower inside the model.
    const named = buildBuildingMesh(
      [
        {
          id: 1,
          p: [0, 0, 20, 0, 20, 20, 0, 20],
          h: 105,
          n: 'Kenyatta International Convention Centre',
        },
      ],
      1,
    )
    const plain = buildBuildingMesh(
      [{ id: 1, p: [0, 0, 20, 0, 20, 20, 0, 20], h: 105, n: 'Some Other Tower' }],
      1,
    )
    expect(named.indices.length).not.toBe(plain.indices.length)
    expect(named.positions.length).toBeGreaterThan(0)
    // The plain one is a straight extrusion; the landmark is a lathe.
    expect(named.indices.length).toBeGreaterThan(plain.indices.length)
  })
})

describe('vertices the renderer never draws', () => {
  // The lathe used to build the ring a dome's crown collapses to, and then close the shape
  // with a separate tip vertex, leaving `segments` orphaned vertices per crown. Nothing on
  // screen changed, so only an exporter noticed: three warned that the normals it was
  // writing were not unit length. A mesh should not carry geometry no triangle uses.
  for (const landmark of LANDMARKS) {
    it(`leaves no orphaned or zero-normal vertices on the ${landmark.kind}`, () => {
      const mesh = landmark.build({ x: 0, z: 0, radius: 28, height: 40 })
      const used = new Set(mesh.indices)
      expect(used.size).toBe(mesh.positions.length / 3)
      for (let i = 0; i < mesh.normals.length; i += 3) {
        expect(Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2])).toBeCloseTo(
          1,
          3,
        )
      }
    })
  }
})
