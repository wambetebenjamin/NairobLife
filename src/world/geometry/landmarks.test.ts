import { describe, expect, it } from 'vitest'
import { buildBuildingMesh } from './buildings'
import { hexToLinear } from './palette'
import { loadBakedZone } from '../../testing/zoneFixture'
import type { ZoneBuilding } from '../zone/format'
import metricsRows from '../../../docs/environment/reference/metrics/metrics.json'
import {
  FACADE_PITCH,
  LANDMARKS,
  landmarkFor,
  resolveLandmarkHosts,
  anniversaryTowers,
  archives,
  clockTower,
  frameOf,
  hex,
  hilton,
  icea,
  jamiaMosque,
  kencom,
  kicc,
  railwayStation,
  teleposta,
  type LandmarkMesh,
  type Plot,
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

  it('builds the Archives with a red-columned portico in front of a cream wall', () => {
    // The single thing that identifies this building in every photograph is the portico of
    // red-brown columns standing in front of a pale wall. A model that has the right massing
    // but the wrong columns is the mistake this file exists to catch.
    const mesh = archives({ x: 0, z: 0, radius: 33, height: 7.6 })
    const { maxY } = inspect(mesh)
    // Still a low building: two storeys, an attic and a mast.
    expect(maxY).toBeGreaterThan(9)
    expect(maxY).toBeLessThan(16)
    expect(mesh.indices.length / 3).toBeGreaterThan(900)

    // Columns: vertices in the maroon of the reference, and they are in the minority, which
    // is what a portico is. Compared in the same linear space the mesh stores.
    const maroon = hex('#8a4c43')
    let columns = 0
    for (let i = 0; i < mesh.colors.length; i += 3) {
      if (
        Math.hypot(
          mesh.colors[i] - maroon[0],
          mesh.colors[i + 1] - maroon[1],
          mesh.colors[i + 2] - maroon[2],
        ) < 0.02
      )
        columns++
    }
    expect(columns).toBeGreaterThan(120)

    // Relief: geometry standing proud of the wall plane, not a painted facade. On a square
    // plot the wall face is at 0.72 * 33 / sqrt(2), so count vertices further out than that.
    const wall = (33 / Math.SQRT2) * 0.72
    let proud = 0
    for (let i = 0; i < mesh.positions.length; i += 3) {
      if (Math.abs(mesh.positions[i + 2]) > wall + 0.35) proud++
    }
    expect(proud).toBeGreaterThan(200)
  })

  it('turns the Archives colonnade to the frontage the player is dropped on', () => {
    // The mapped outline is a wedge between two streets, and the game's Moi Avenue teleport
    // lands east of the block. So the portico has to project on the elevation that faces the
    // player, not on the one behind the mass: for this bearing that is local -z. The other
    // long elevation is still articulated, but it is the plainer of the two.
    const ring = [-26.5, -17.9, 5.2, -17.9, 26.5, 8.1, 18.4, 17.9, -8.9, 17.9, -26.5, -2.3]
    const mesh = archives({ x: 0, z: 0, radius: 32, height: 7.6, ring })
    let long = 0
    let deep = 0
    let front = 0
    let back = 0
    for (let i = 0; i < mesh.positions.length; i += 3) {
      long = Math.max(long, Math.abs(mesh.positions[i]))
      deep = Math.max(deep, Math.abs(mesh.positions[i + 2]))
      if (mesh.positions[i + 1] > 9) continue
      front = Math.max(front, mesh.positions[i + 2])
      back = Math.max(back, -mesh.positions[i + 2])
    }
    expect(long).toBeGreaterThan(deep)
    expect(back).toBeGreaterThan(front * 1.15)
    // And the face the player does not arrive on is not a blank wall: it carries the same
    // band of upper windows, which is the mistake the baseline screenshots recorded.
    const maroon = hex('#8a4c43')
    let east = 0
    let west = 0
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const glass =
        Math.hypot(
          mesh.colors[i] - maroon[0],
          mesh.colors[i + 1] - maroon[1],
          mesh.colors[i + 2] - maroon[2],
        ) < 0.02
      if (!glass) continue
      if (mesh.positions[i + 2] < 0) east++
      else west++
    }
    expect(east).toBeGreaterThan(west * 4)
  })

  it('keeps a model upright when its plot stands on a bearing', () => {
    // Turning the model to its mapped outline rotates x and z only. One version of this
    // forgot to copy y across, and every landmark on a wedge came out flat on the
    // pavement; the height of the turned model has to match the unturned one.
    const ring = [-26.5, -17.9, 5.2, -17.9, 26.5, 8.1, 18.4, 17.9, -8.9, 17.9, -26.5, -2.3]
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
    expect(mesh.indices.length / 3).toBeGreaterThan(2000)

    // The reference elevation is a grid of recesses, so the facade must have panes *behind*
    // the frame: measure the depths the street elevation actually presents. A flat box would
    // show one; a real grid shows the wall, the pane and the projecting piers.
    const depths = new Set<number>()
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const y = mesh.positions[i + 1]
      if (y < 8 || y > 34) continue
      if (mesh.positions[i + 2] < 0) continue
      depths.add(Math.round(mesh.positions[i + 2] * 4))
    }
    expect(depths.size).toBeGreaterThan(6)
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

  it('stays inside the mapped outline it was drawn on', () => {
    // The real constraint is not the circumscribed circle the old check used — a 100 m-long
    // building fits a circle of that radius while still standing on top of its neighbour.
    // Each model is drawn along its plot's axes, so it has to fit the *rectangle*: local x is
    // the long side, local z the short one, and nothing may cross either.
    const rect = (length: number, depth: number, bearing: number) => {
      const u: [number, number] = [Math.cos(bearing), Math.sin(bearing)]
      const v: [number, number] = [-u[1], u[0]]
      const corners = [
        [-length / 2, -depth / 2],
        [length / 2, -depth / 2],
        [length / 2, depth / 2],
        [-length / 2, depth / 2],
      ]
      return corners.flatMap(([a, b]) => [a * u[0] + b * v[0], a * u[1] + b * v[1]])
    }
    const plots: [string, (p: Plot) => LandmarkMesh, number, number, number][] = [
      // Each pair is the mapped outline's long side and short side, in metres, at the
      // bearing the outline sits on. Teleposta and ICEA are deeper than they are wide, which
      // is the point of normalising the frame: the model still gets its long axis along x.
      ['kencom', kencom, 100.4, 48.3, 2.68],
      ['archives', archives, 63.8, 35.9, 1.08],
      ['hilton', hilton, 84.2, 57.2, 0.45],
      ['teleposta', teleposta, 54.9, 47.3, 3.1],
      ['icea', icea, 61.3, 47.6, 1.12],
      ['anniversaryTowers', anniversaryTowers, 58.3, 54.8, 0.44],
    ]
    for (const [name, build, length, depth, bearing] of plots) {
      const ring = rect(length, depth, bearing)
      const plot = { x: 0, z: 0, radius: Math.hypot(length, depth) / 2, height: 40, ring }
      const frame = frameOf(plot)
      expect(frame.halfU, `${name} long axis`).toBeCloseTo(length / 2, 0)
      expect(frame.halfV, `${name} short axis`).toBeCloseTo(depth / 2, 0)
      const mesh = build(plot)
      const cos = Math.cos(frame.yaw)
      const sin = Math.sin(frame.yaw)
      let u = 0
      let v = 0
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const wx = mesh.positions[i] - frame.ox
        const wz = mesh.positions[i + 2] - frame.oz
        u = Math.max(u, Math.abs(wx * cos - wz * sin))
        v = Math.max(v, Math.abs(wx * sin + wz * cos))
      }
      expect(u, `${name} reaches past the long end of its outline`).toBeLessThanOrEqual(
        frame.halfU + 0.05,
      )
      expect(v, `${name} reaches past the short end of its outline`).toBeLessThanOrEqual(
        frame.halfV + 0.05,
      )
    }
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

describe('which footprint carries a landmark', () => {
  const zone = loadBakedZone()
  const hosts = resolveLandmarkHosts(zone.buildings, zone.q)
  const metres = (b: ZoneBuilding) => b.p.map((v) => v / zone.q)
  const centre = (b: ZoneBuilding) => {
    const ring = metres(b)
    let x = 0
    let z = 0
    for (let i = 0; i < ring.length; i += 2) {
      x += ring[i]
      z += ring[i + 1]
    }
    return { x: x / (ring.length / 2), z: z / (ring.length / 2) }
  }

  it('finds the KICC tower, which the map left unnamed', () => {
    // Three ways are involved and none of them is what the register used to expect: the
    // drum of the tower has no name, the name sits on a crown stacked 102 m above it, and a
    // low wing beside it carries nearly the same name. Matching on the name alone therefore
    // drew nothing at all, which is how the game shipped with two boxes at City Square.
    const named = zone.buildings.filter((b) =>
      /^kenyatta international (convention|conference) centre$/i.test(b.n ?? ''),
    )
    expect(named.length).toBeGreaterThan(1)
    // None of the ways the map names is allowed to draw the model…
    for (const b of named) expect(hosts.suppress.has(b.id), `${b.n} ${b.id}`).toBe(true)
    // …and exactly one way in the whole zone does: the tower's drum, which has no name.
    const carriers = zone.buildings.filter(
      (b) =>
        (b.b ?? 0) < 0.5 &&
        !hosts.suppress.has(b.id) &&
        landmarkFor(hosts.alias.get(b.id) ?? b.n)?.kind === 'kicc',
    )
    expect(carriers).toHaveLength(1)
    const tower = carriers[0]
    expect(tower.n).toBeUndefined()
    expect(hosts.alias.get(tower.id)).toBe('Kenyatta International Convention Centre')
    // On the drum: 94 m of tower plus the crown above it, about 34 m across, and the model
    // stands where the drum is.
    const plot = hosts.plots.get(tower.id)!
    expect(plot.height).toBeGreaterThan(100)
    expect(plot.radius).toBeLessThan(25)
    expect(Math.hypot(plot.x - centre(tower).x, plot.z - centre(tower).z)).toBeLessThan(plot.radius)
    // And the model really replaces the extrusion.
    const before = buildBuildingMesh([tower!], zone.q)
    const after = buildBuildingMesh([tower!], zone.q, hosts)
    expect(after.indices.length).toBeGreaterThan(before.indices.length * 2)
  })

  it('leaves every landmark that the map names well exactly where it was', () => {
    // The aliasing exists for KICC. If it moved a landmark that already resolves, it would
    // be moving a building on screen, and its collision with it.
    let aliased = 0
    for (const def of LANDMARKS) {
      // The way the bake will really build this model on, by the same rule the bake uses:
      // grounded, not suppressed, and resolving to this landmark under its own or its borrowed
      // name. KICC's answer is the unnamed drum, which no name-based filter could find.
      const chosen = zone.buildings.filter(
        (b) =>
          (b.b ?? 0) < 0.5 &&
          !hosts.suppress.has(b.id) &&
          landmarkFor(hosts.alias.get(b.id) ?? b.n)?.kind === def.kind,
      )
      if (chosen.length === 0) continue
      expect(chosen.length, def.kind).toBe(1)
      if (hosts.alias.has(chosen[0].id)) aliased++
      const plot = hosts.plots.get(chosen[0].id)!
      // The same plot the old inline code computed: the footprint's own middle and reach.
      // Compared to a vertex average rather than a second centroid implementation, with the
      // tolerance of the shape, which is enough to notice a model that moved buildings.
      expect(Math.hypot(plot.x - centre(chosen[0]).x, plot.z - centre(chosen[0]).z)).toBeLessThan(
        plot.radius,
      )
      expect(plot.height).toBeGreaterThanOrEqual(chosen[0].h)
      expect(plot.radius).toBeGreaterThan(0)
    }
    expect(aliased).toBe(1) // only the unnamed drum needed the borrowing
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

it('arches the Kencom recesses instead of squaring them off', () => {
  // The reference shows round-headed recesses; the first attempt faked them with two boxes and
  // the design review caught them reading as tabs. This asserts the curve is structurally there.
  //
  // Take one storey band of the front elevation, bin its dark glass vertices by x, and record
  // the highest glass vertex in each bin. Over a rectangle every bin inside an opening returns
  // the same ceiling, so almost no bin sits below the global top. Over an arc the glass rises
  // from the springing at each side of the light to its crown in the middle, so a third or more
  // of the bins sit measurably lower than the crown. Setting `head: false` on Kencom fails here.
  const ring = [-50.2, -24.1, 50.2, -24.1, 50.2, 24.1, -50.2, 24.1]
  const mesh = kencom({ x: 0, z: 0, radius: 56, height: 38.2, ring })
  const glass = hex('#2f3a38')
  const tops = new Map<number, number>()
  for (let i = 0; i < mesh.positions.length; i += 3) {
    if (
      Math.hypot(
        mesh.colors[i] - glass[0],
        mesh.colors[i + 1] - glass[1],
        mesh.colors[i + 2] - glass[2],
      ) > 0.02
    )
      continue
    const x = mesh.positions[i]
    const y = mesh.positions[i + 1]
    const z = mesh.positions[i + 2]
    // The front elevation only, inside one storey band so the profile is not flattened by the
    // storeys above and below.
    if (z < 15 || Math.abs(x) > 44 || y < 30 || y > 37.6) continue
    tops.set(Math.round(x * 5), Math.max(tops.get(Math.round(x * 5)) ?? -Infinity, y))
  }
  const values = [...tops.values()]
  expect(values.length).toBeGreaterThan(60)
  const crown = Math.max(...values)
  const lower = values.filter((y) => crown - y > 0.12).length
  expect(lower / values.length).toBeGreaterThan(0.28)
})

describe('reference metrics', () => {
  // The photographs in docs/environment/reference/images are measured by
  // scripts/geometry/measure-references.py, which resolves the window pitch of each facade with a
  // whitened FFT. That measurement is the acceptance target for a facade, so the numbers the model
  // draws and the numbers the image shows are pinned to each other here: widen a bay count without
  // re-measuring the reference and this test fails.
  const rows = metricsRows as Array<{
    model: string
    kind: string
    gradable: boolean
    image: string | null
    measured_bays: number | null
    modelled_lights: number | null
    verdict: string
  }>

  it('covers every landmark the register can build', () => {
    const measured = rows.map((r) => r.model).sort()
    expect(measured).toEqual(['anniversary', 'archives', 'hilton', 'icea', 'kencom', 'teleposta'])
  })

  it('agrees with the geometry on the rhythm it declares', () => {
    for (const row of rows) {
      const kind = row.model === 'anniversary' ? 'anniversaryTowers' : row.model
      const spec = FACADE_PITCH[kind]
      if (spec.bays === 0) {
        // Declared unmodellable-to-measurable: the drum is a lathe of floor bands, not a grid of
        // columns, so metrics.json must record that there is no count to grade.
        expect(
          row.modelled_lights,
          `${row.model}: declared unmeasurable, so metrics must say null`,
        ).toBeNull()
        continue
      }
      const pitch = spec.bays * spec.lights * spec.across
      expect(row.modelled_lights, `${row.model}: metrics.json vs FACADE_PITCH`).toBe(pitch)
    }
  })

  it('leaves no measured facade disagreeing with its model', () => {
    for (const row of rows) {
      if (!row.image) {
        // A sheet with no licensed photograph cannot be measured, and says so instead of
        // pretending. Those models carry no claim of photographic verification.
        expect(row.verdict).toBe('no photograph in the pack to measure')
        continue
      }
      if (!row.gradable) continue
      expect(
        row.verdict,
        `${row.model}: measured ${row.measured_bays}, modelled ${row.modelled_lights}`,
      ).toBe('matches')
    }
  })
})

describe('the landmark masonry is not chalk', () => {
  // The hand-built landmarks are the buildings everybody looks at, and every one of them was mixed
  // in the #e0-#f7 cream range: KICC's drum, Parliament's stone, the Hilton's banding. Under a
  // midday sun those tones sit close enough to white that the model's own mouldings disappeared —
  // the "washed-out whitish buildings" report, in the one place a player is certain to be staring.
  // Landmark colours are literals in this file rather than entries in ./palette, so the rule is
  // read off the source the same way layers.test.ts reads imports.
  const SOURCES = import.meta.glob<string>(['./landmarks.ts'], {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  const code = Object.values(SOURCES)[0]
  const MASONRY = /const (wall|stone|frame|pier|trim|podium|band|fin) = hex\('(#[0-9a-f]{6})'\)/gi
  // The same linear-light luminance palette.test.ts measures WALLS_* with, so the ceiling on a
  // landmark's wall and the ceiling on a mapped one mean the same thing.
  const luma = (hex: string) => {
    const [r, g, b] = hexToLinear(hex)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }

  it('has tones to check', () => {
    expect([...code.matchAll(MASONRY)].length).toBeGreaterThan(10)
  })

  it('keeps every wall, band and frame below the range that blows out', () => {
    for (const [, kind, hex] of code.matchAll(MASONRY))
      // 0.7 linear is about #ddd: bright paint in full sun. The chalk this replaced was 0.78, and
      // a whole skyline of 0.78s is what lost every building its edges.
      expect(luma(hex), `${kind} ${hex}`).toBeLessThan(0.7)
  })

  it('paints them warm, because Nairobi render is mixed from earth', () => {
    const tones = [...code.matchAll(MASONRY)].map(([, , hex]) => hex)
    const warm = tones.filter((hex) => {
      const n = parseInt(hex.slice(1), 16)
      return ((n >> 16) & 255) > (n & 255)
    }).length
    expect(warm / tones.length).toBeGreaterThanOrEqual(0.8)
  })
})
