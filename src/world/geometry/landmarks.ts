/**
 * The buildings you would recognise from the shape alone.
 *
 * Everything else in this city is a mapped footprint extruded to its mapped height, which
 * is right for the everyday fabric: a hundred thousand buildings that nobody looks at
 * twice. It is wrong for the handful of buildings that *are* Nairobi, because their shape
 * is the point. KICC is not a box; it is a round tower standing in a flared skirt. The
 * Parliament clock tower is not a 10 m box.
 *
 * So each landmark here is built by hand — lathes, rings and stacks — and takes the place
 * of the footprint the map gave it. The footprint stays in the zone file, and its centre
 * and extent are used as the model's anchor, so the model stands where the building is;
 * but the triangles are ours.
 *
 * The CBD models below follow the photographic reference pack in
 * docs/environment/reference (61 sheets, 192 view targets). Colours and proportions are
 * art-direction readings of those sheets, not photogrammetry: no reference photo is used
 * as a texture, and no real logo or signage is reproduced.
 *
 * As with everything in `geometry/`, this runs in the worker and knows nothing about
 * three.js: plain typed arrays, wrapped by `toBufferGeometry`.
 */
import { pointInRing, ringCentroid } from '../../core/geom2d'
import type { ZoneBuilding } from '../zone/format'

/** Vertex data, in the same layout as the building mesh so the two can share a material. */
export interface LandmarkMesh {
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  uvs: Float32Array
  facades: Float32Array
  indices: Uint32Array
}

type RGB = readonly [number, number, number]
type P = readonly [number, number, number]

/** A growable mesh. Normals are averaged per vertex at the end, so lathes look smooth. */
class Lathe {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colors: number[] = []
  private readonly uvs: number[] = []
  private readonly facades: number[] = []
  private readonly indices: number[] = []

  /** Add one vertex; returns its index. */
  vertex(p: P, colour: RGB, facade = 0, seed = 0, u = 0, v = 0): number {
    const index = this.positions.length / 3
    this.positions.push(p[0], p[1], p[2])
    this.normals.push(0, 0, 0)
    this.colors.push(colour[0], colour[1], colour[2])
    this.uvs.push(u, v)
    this.facades.push(seed, facade, 0)
    return index
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c)
  }

  /**
   * A surface of revolution: a profile of (radius, height) points, turned around the y
   * axis. This is what makes the tower round and the skirt flare, with one function.
   *
   * `facade` travels to the window shader, so the tower gets its floor-by-floor glazing
   * rather than a painted pattern.
   */
  lathe(
    cx: number,
    cz: number,
    profile: readonly (readonly [number, number])[],
    colour: RGB,
    options: { segments?: number; facade?: number; seed?: number; cap?: boolean } = {},
  ): void {
    const segments = options.segments ?? 24
    const facade = options.facade ?? 0
    const seed = options.seed ?? 0
    const rings: number[][] = []
    // A profile that ends at radius 0 (a dome's crown) gives every triangle in its last
    // band zero area: two coincident rings. Drop that ring and close the shape with a fan
    // to a single tip vertex instead. Building the ring and then not using it would leave
    // `segments` orphaned, zero-normal vertices on every crown in the city.
    const apex = profile[profile.length - 1][0] < 1e-6
    const used = apex ? profile.slice(0, -1) : profile
    for (let i = 0; i < used.length; i++) {
      const [radius, height] = used[i]
      const ring: number[] = []
      for (let s = 0; s < segments; s++) {
        const angle = (s / segments) * Math.PI * 2
        // Bay numbers around the ring and floors up it, so the window shader has a grid.
        ring.push(
          this.vertex(
            [cx + Math.cos(angle) * radius, height, cz + Math.sin(angle) * radius],
            colour,
            facade,
            seed,
            (s / segments) * Math.round(radius * 2),
            height / 3.4,
          ),
        )
      }
      rings.push(ring)
    }
    // Two rings or more, always; the shape is closed at the top by the apex fan or the cap.
    for (let i = 0; i < rings.length - 1; i++) {
      for (let s = 0; s < segments; s++) {
        const next = (s + 1) % segments
        const a = rings[i][s]
        const b = rings[i][next]
        const c = rings[i + 1][next]
        const d = rings[i + 1][s]
        // Wound outwards: the model is seen from outside, and the ring runs clockwise
        // when seen from above in a right-handed system, so the quad is flipped here.
        this.triangle(a, c, b)
        this.triangle(a, d, c)
      }
    }
    if (apex) {
      // The crown: one vertex, fanned to the ring below it.
      const last = profile[profile.length - 1]
      const tip = this.vertex([cx, last[1], cz], colour, facade, seed)
      const ring = rings[rings.length - 2]
      for (let s = 0; s < segments; s++) {
        this.triangle(tip, ring[(s + 1) % segments], ring[s])
      }
    } else if (options.cap) {
      const last = profile[profile.length - 1]
      const centre = this.vertex([cx, last[1], cz], colour, facade, seed)
      const ring = rings[rings.length - 1]
      for (let s = 0; s < segments; s++) {
        this.triangle(centre, ring[(s + 1) % segments], ring[s])
      }
    }
  }

  /**
   * A barrel vault: an arch running along z, springing at `base` and rising by `rise`.
   *
   * This is the one thing a lathe cannot do. A lathe turns a profile about the y axis, so
   * an arch — a profile that crosses its own axis — comes out as a ring mirrored through
   * the centre, with a fan of zero-area triangles at the crown. Here the arch is swept
   * along z instead, which is what an arch actually is.
   *
   * One skin, not two: a roof is a surface, and the inner face is the same surface seen
   * from below. Emitting both would double the triangles and make them z-fight.
   */
  arch(
    cx: number,
    cz: number,
    half: number,
    base: number,
    rise: number,
    length: number,
    colour: RGB,
    options: { steps?: number; facade?: number; seed?: number; thickness?: number } = {},
  ): void {
    const steps = options.steps ?? 10
    const facade = options.facade ?? 0
    const seed = options.seed ?? 0
    const thickness = options.thickness ?? 0.5
    const outerZ = cz - length / 2
    const innerZ = cz + length / 2
    const outer: number[] = []
    const inner: number[] = []
    for (let i = 0; i <= steps; i++) {
      const angle = (i / steps) * Math.PI
      const x = cx + Math.cos(angle) * half
      const y = base + Math.sin(angle) * rise
      outer.push(this.vertex([x, y, outerZ], colour, facade, seed, (x - cx) / 3.2, y / 3.4))
      inner.push(this.vertex([x, y, innerZ], colour, facade, seed, (x - cx) / 3.2, y / 3.4))
    }
    // Outer face and underside are the same quads: emit each once, wound outwards.
    for (let i = 0; i < steps; i++) {
      this.triangle(outer[i], outer[i + 1], inner[i + 1])
      this.triangle(outer[i], inner[i + 1], inner[i])
    }
    // End walls, so the ends of the vault are open no longer. They are a fan from the
    // centre of the base, not from a corner of the arch: the two ends of an arch sit at
    // y = base, and fanning from one of them gives a row of zero-area slivers.
    for (const [end, z, near] of [
      [outer, outerZ, true],
      [inner, innerZ, false],
    ] as [number[], number, boolean][]) {
      const foot = this.vertex([cx, base, z], colour, facade, seed)
      for (let i = 0; i < steps; i++) {
        if (near) this.triangle(foot, end[i], end[i + 1])
        else this.triangle(foot, end[i + 1], end[i])
      }
    }
    // And a band of thickness along each side, under the springing.
    for (const i of [0, steps]) {
      const x = i === 0 ? cx - half : cx + half
      this.box([x, base - thickness / 2, cz], [thickness, thickness, length], colour, facade, seed)
    }
  }

  /** A flat disc: a roof, a plinth, the top of a low wall. */
  disc(cx: number, y: number, cz: number, radius: number, colour: RGB, segments = 24): void {
    const ring: number[] = []
    for (let s = 0; s < segments; s++) {
      const angle = (s / segments) * Math.PI * 2
      ring.push(
        this.vertex([cx + Math.cos(angle) * radius, y, cz + Math.sin(angle) * radius], colour, 0),
      )
    }
    const centre = this.vertex([cx, y, cz], colour, 0)
    for (let s = 0; s < segments; s++) this.triangle(centre, ring[(s + 1) % segments], ring[s])
  }

  /**
   * An arched opening: a rectangle with a true semicircular head, swept as a fan in the plane
   * of the wall. This is the shape a recess in Kencom or the Archives actually is, and no
   * arrangement of cuboids gives it — the first version faked it with two corner boxes and read
   * as a pair of tabs, which is exactly what the design review caught.
   *
   * `half` is the radius of the head, `bottom` to `spring` the rectangular part, and the arc
   * carries on to spring + half. `dir` is the way the opening faces (front elevations +1).
   */
  archOpening(
    cx: number,
    cz: number,
    half: number,
    bottom: number,
    spring: number,
    colour: RGB,
    dir: number,
    facade = 0,
    seed = 0,
    steps = 7,
  ): void {
    // vertex() takes UVs in its last two slots, not a normal: the mesh's normals are recomputed
    // from the winding when the building mesh is assembled, so the fan above has to be wound the
    // right way round for the elevation it faces.
    const footL = this.vertex([cx - half, bottom, cz], colour, facade, seed, -1, 0)
    const footR = this.vertex([cx + half, bottom, cz], colour, facade, seed, 1, 0)
    const springL = this.vertex([cx - half, spring, cz], colour, facade, seed, -1, 1)
    const springR = this.vertex([cx + half, spring, cz], colour, facade, seed, 1, 1)
    if (dir > 0) {
      this.triangle(footL, footR, springR)
      this.triangle(footL, springR, springL)
    } else {
      this.triangle(footR, footL, springL)
      this.triangle(footR, springL, springR)
    }
    const hub = this.vertex([cx, spring, cz], colour, facade, seed, 0, 1)
    const arc: number[] = []
    for (let i = 0; i <= steps; i++) {
      const angle = (i / steps) * Math.PI
      arc.push(
        this.vertex(
          [cx + Math.cos(angle) * half, spring + Math.sin(angle) * half, cz],
          colour,
          facade,
          seed,
          Math.cos(angle),
          1 + Math.sin(angle),
        ),
      )
    }
    for (let i = 0; i < steps; i++) {
      if (dir > 0) this.triangle(hub, arc[i], arc[i + 1])
      else this.triangle(hub, arc[i + 1], arc[i])
    }
  }

  /** A box, for the parts of a landmark that are square. */
  box(
    centre: P,
    size: readonly [number, number, number],
    colour: RGB,
    facade = 0,
    seed = 0,
    yaw = 0,
  ): void {
    const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2]
    const corners: P[] = [
      [-hx, -hy, -hz],
      [hx, -hy, -hz],
      [hx, hy, -hz],
      [-hx, hy, -hz],
      [-hx, -hy, hz],
      [hx, -hy, hz],
      [hx, hy, hz],
      [-hx, hy, hz],
    ]
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    const placed = corners.map(
      ([x, y, z]) =>
        [centre[0] + x * cos + z * sin, centre[1] + y, centre[2] - x * sin + z * cos] as P,
    )
    const faces = [
      [4, 5, 6, 7],
      [1, 0, 3, 2],
      [5, 1, 2, 6],
      [0, 4, 7, 3],
      [7, 6, 2, 3],
      [0, 1, 5, 4],
    ]
    for (const face of faces) {
      const base = face.map((i) =>
        this.vertex(placed[i], colour, facade, seed, placed[i][0] / 3.2, placed[i][1] / 3.4),
      )
      this.triangle(base[0], base[1], base[2])
      this.triangle(base[0], base[2], base[3])
    }
  }

  finish(): LandmarkMesh {
    // Face normals, accumulated onto their vertices. Smooth lathes, hard boxes: a box's
    // corners get the same normal from each of its three faces and average to a diagonal,
    // so boxes are built with duplicated corners and come out flat anyway.
    const normals = this.normals
    for (let i = 0; i < this.indices.length; i += 3) {
      const a = this.indices[i] * 3
      const b = this.indices[i + 1] * 3
      const c = this.indices[i + 2] * 3
      const px = this.positions
      const ux = px[b] - px[a]
      const uy = px[b + 1] - px[a + 1]
      const uz = px[b + 2] - px[a + 2]
      const vx = px[c] - px[a]
      const vy = px[c + 1] - px[a + 1]
      const vz = px[c + 2] - px[a + 2]
      const nx = uy * vz - uz * vy
      const ny = uz * vx - ux * vz
      const nz = ux * vy - uy * vx
      for (const at of [a, b, c]) {
        normals[at] += nx
        normals[at + 1] += ny
        normals[at + 2] += nz
      }
    }
    for (let i = 0; i < normals.length; i += 3) {
      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1
      normals[i] /= length
      normals[i + 1] /= length
      normals[i + 2] /= length
    }
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(normals),
      colors: new Float32Array(this.colors),
      uvs: new Float32Array(this.uvs),
      facades: new Float32Array(this.facades),
      indices: new Uint32Array(this.indices),
    }
  }
}

/** sRGB hex to linear RGB, matching how the rest of the city is coloured. */
export function hex(hexColour: string): RGB {
  const value = parseInt(hexColour.slice(1), 16)
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return [channel(16), channel(8), channel(0)]
}

/** What a landmark needs to know about where it stands. */
export interface Plot {
  x: number
  z: number
  /** Half the width of the mapped footprint, in metres. The model should fit inside it. */
  radius: number
  /** The mapped height, in metres. */
  height: number
  /**
   * The mapped outline, in metres, in world axes (the zone ring, unwrapped). A model that
   * has a front door uses this to turn the building the right way round; the tests may
   * leave it out, in which case `frameOf` falls back to a square.
   */
  ring?: number[]
}

/**
 * KICC: the Kenyatta International Convention Centre.
 *
 * The real thing is a 28-storey round tower of glass and concrete standing in a much wider
 * flared plinth, like a candle in a saucer, with a smaller drum and a spire on the roof.
 * Its silhouette is the whole reason it is a landmark, so the model is built as a lathe:
 * the skirt flares out to the full footprint, the tower rises from it, the crown steps in.
 *
 * The plinth is 105 m across on the map; the tower above it is about 45.
 */
export function kicc(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const RADIUS = Math.max(18, plot.radius)
  const TOWER = RADIUS * 0.42
  const concrete = hex('#b9b2a4')
  const glass = hex('#7d8f96')
  const stone = hex('#c9c1b0')
  const dark = hex('#4a4a48')

  // The flared skirt: the full footprint at the ground, narrowing to the tower's base.
  b.lathe(
    0,
    0,
    [
      [RADIUS, 0],
      [RADIUS * 0.99, 3],
      [RADIUS * 0.92, 9],
      [RADIUS * 0.74, 15],
      [RADIUS * 0.56, 20],
      [TOWER * 1.04, 24],
    ],
    stone,
    { segments: 40, facade: 2, seed: 0.31 },
  )

  // The tower: ribbed glass, 27 floors up to the crown.
  const towerTop = Math.min(plot.height * 0.82, 100)
  b.lathe(
    0,
    0,
    [
      [TOWER, 24],
      [TOWER * 1.02, towerTop * 0.5],
      [TOWER, towerTop],
    ],
    glass,
    { segments: 40, facade: 3, seed: 0.31 },
  )

  // The crown: a narrower drum above the tower, then a slim spire.
  b.lathe(
    0,
    0,
    [
      [TOWER, towerTop],
      [TOWER * 0.82, towerTop + 4],
      [TOWER * 0.8, towerTop + 7],
    ],
    concrete,
    { segments: 32, facade: 2, seed: 0.31 },
  )
  b.lathe(
    0,
    0,
    [
      [TOWER * 0.16, towerTop + 7],
      [TOWER * 0.07, towerTop + 22],
    ],
    dark,
    { segments: 12 },
  )
  // And a cap, so the spire is not hollow when seen from below.
  b.disc(0, towerTop + 7, 0, TOWER * 0.8, concrete, 32)

  return b.finish()
}

/**
 * The Parliament clock tower: a square stone tower with a clock stage near the top, a
 * parapet, and a shallow pyramid roof.
 *
 * The map gives it a 10 m footprint 40 m high, which is the footprint of the tower's base
 * rather than of a 40 m shaft: the real tower is a good deal shorter and wider than that,
 * and stands in the Parliament grounds. So the model is built to look right — a solid
 * shaft with the clock stage high up — rather than to fill 40 m of invented height. The
 * 40 m in the zone file still sets the case the model has to fit inside.
 */
export function clockTower(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  // A square shaft built 2W across has its corners at W*sqrt(2) from the centre, and the
  // plot's radius is the furthest corner, so W is the radius over sqrt(2) — not the radius.
  const W = Math.max(3, plot.radius / Math.SQRT2)
  // The model is a clock tower, not a 40 m shaft: the map's height is the envelope it must
  // fit inside, and the tower uses about four fifths of it.
  const H = plot.height * 0.8
  const stone = hex('#c2ab86')
  const trim = hex('#c3a97f')
  const slate = hex('#5b5f5c')

  // Shaft, stepping in slightly at the clock stage.
  b.box([0, H * 0.42, 0], [W * 2, H * 0.84, W * 2], stone, 1, 0.2)
  b.box([0, H * 0.84 + 0.6, 0], [W * 2.12, 1.2, W * 2.12], trim, 0, 0.2)

  // The clock stage: four faces, each with a dark clock face inset.
  const stageBottom = H * 0.84 + 1.2
  const stageHeight = H * 0.1
  b.box([0, stageBottom + stageHeight / 2, 0], [W * 2, stageHeight, W * 2], trim, 1, 0.2)
  for (let side = 0; side < 4; side++) {
    const angle = (side / 4) * Math.PI * 2
    const dx = Math.sin(angle)
    const dz = Math.cos(angle)
    // Set the faces very slightly into the stage, so no clock dial pokes out of the plot.
    b.box(
      [dx * W * 0.97, stageBottom + stageHeight / 2, dz * W * 0.97],
      [W * 1.1, stageHeight * 0.62, W * 0.12],
      slate,
      0,
      0.2,
      angle,
    )
  }

  // Parapet, then the pyramid roof. Both stay inside the mapped footprint: a tower that
  // overhangs its plot grows through whatever is mapped next to it.
  const parapet = stageBottom + stageHeight
  // The cap's corners must stay inside the plot too, and a square cap's corner is
  // sqrt(2) further out than its face, so the cap is bounded by the radius over sqrt(2).
  const cap = Math.min(W * 1.12, plot.radius / Math.SQRT2)
  b.box([0, parapet + 0.8, 0], [cap * 2, 1.6, cap * 2], trim, 0, 0.2)
  b.lathe(
    0,
    0,
    [
      [cap * 0.98, parapet + 1.6],
      [cap * 0.2, parapet + 1.6 + Math.min(6, H * 0.14)],
    ],
    slate,
    { segments: 4, facade: 0 },
  )
  b.disc(0, parapet + 1.6, 0, cap * 0.98, slate, 4)

  return b.finish()
}

/**
 * Jamia Mosque: the silver domes and the two minarets, which is what you see of it from
 * Banda Street. The mapped footprint is 106 m wide — the whole walled compound — so the
 * mosque itself takes the middle third of it, with the courtyards left to the ground.
 */
export function jamiaMosque(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const SIDE = Math.max(10, plot.radius * 0.62)
  const WALL = 8
  const white = hex('#cbc2ad')
  const dome = hex('#b8b9b4')
  const trim = hex('#9a8f79')

  // The prayer hall, square, with a low wall around the courtyard.
  b.box([0, WALL / 2, 0], [SIDE * 1.1, WALL, SIDE * 1.1], trim, 0, 0.4)
  b.box([0, WALL + SIDE * 0.28, 0], [SIDE * 1.16, SIDE * 0.56, SIDE * 1.16], white, 1, 0.4)

  // The main dome: a dome is a half-ellipse, so five points of a lathe is plenty.
  const roof = WALL + SIDE * 0.56
  const domeRadius = SIDE * 0.42
  const rings: [number, number][] = []
  for (let i = 0; i <= 8; i++) {
    const angle = (i / 8) * (Math.PI / 2)
    rings.push([Math.cos(angle) * domeRadius, roof + Math.sin(angle) * domeRadius * 0.86])
  }
  b.lathe(0, 0, rings, dome, { segments: 28, cap: false })
  // The finial on the dome's crown. Slim, but not so slim that its tip collapses to a
  // line of degenerate triangles.
  b.lathe(
    0,
    0,
    [
      [0.7, roof + domeRadius * 0.86],
      [0.45, roof + domeRadius * 0.86 + 2],
      [0.14, roof + domeRadius * 0.86 + 4.5],
    ],
    dome,
    { segments: 8 },
  )

  // Two minarets at the front corners, each a slim shaft with its own small dome.
  for (const side of [-1, 1]) {
    const x = side * SIDE * 0.52
    const z = SIDE * 0.52
    const shaft = WALL + SIDE * 0.9
    b.lathe(
      x,
      z,
      [
        [1.5, 0],
        [1.2, shaft * 0.5],
        [1.0, shaft],
      ],
      white,
      { segments: 12, facade: 1, seed: 0.4 },
    )
    b.lathe(
      x,
      z,
      [
        [1.0, shaft],
        [1.5, shaft + 1.6],
        [0.7, shaft + 3.4],
      ],
      dome,
      { segments: 12 },
    )
    // Close the dome with a cap, and give it a small finial so the top is not a lid.
    b.lathe(
      x,
      z,
      [
        [0.7, shaft + 3.4],
        [0.16, shaft + 4.4],
      ],
      dome,
      { segments: 12 },
    )
  }

  return b.finish()
}

/**
 * The toolkit every hand-built CBD model below uses.
 *
 * A landmark is recognised by its *relief*: the shadow line under a cornice, a column
 * standing proud of the wall, a window set back into its reveal. `buildBuildingMesh` gets
 * away with painting windows onto a flat extrusion because that is what a thousand ordinary
 * blocks look like from a moving car. These are the buildings people navigate by, so their
 * facades are geometry. Reading the reference photographs as depth rather than as colour is
 * the whole reason these functions exist: an elevation of a model that is flat from four
 * metres away has not been modelled, only coloured.
 */

/** Which elevation of a model is being worked on, in the model's own axes. */
type Elevation = 'front' | 'back' | 'left' | 'right'

/** An elevation: the plane its wall face sits on, and which way it looks. */
interface Face {
  elevation: Elevation
  /** The half-extent of the mass on this axis, in metres. */
  at: number
}

/** Where a point on an elevation lands in model space: `along` runs with the wall, `out` stands off it. */
function onFace(face: Face, along: number, y: number, out: number): P {
  switch (face.elevation) {
    case 'front':
      return [along, y, face.at + out]
    case 'back':
      return [along, y, -face.at - out]
    case 'left':
      return [-face.at - out, y, along]
    case 'right':
      return [face.at + out, y, along]
  }
}

/** A box's size, measured along the wall and out of it. */
function across(
  face: Face,
  along: number,
  y: number,
  out: number,
): readonly [number, number, number] {
  return face.elevation === 'left' || face.elevation === 'right' ? [out, y, along] : [along, y, out]
}

interface FacadeSpec {
  /** Span covered along the wall. */
  from: number
  to: number
  base: number
  top: number
  bays: number
  storeys: number
  /** How far the concrete grid stands out from the wall behind it, in metres. */
  depth: number
  /** Pier width as a fraction of a bay. */
  pier?: number
  /** Spandrel band thickness as a fraction of a storey. */
  band?: number
  /**
   * `strip` runs one continuous sheet of glazing up each bay, which is how a tower with
   * vertical fins reads. Otherwise each cell gets its own pane, which is how a building with
   * punched windows reads, and is what the Archives and Kencom references show.
   */
  strip?: boolean
  /** Fill the top corners of every cell: the rounded head of a recess, in two boxes. */
  head?: boolean
  /**
   * Panes per bay. Kencom's recesses are paired — two narrow lights under one rounded head —
   * and a single wide pane per bay reads as a different building. The bars between are frame
   * colour, so they cost one box each.
   */
  mullion?: number
  frame: RGB
  glass: RGB
  /** A third colour for the sill line under each pane, where the reference has one. */
  sill?: RGB
  seed?: number
}

/**
 * An elevation built as a projecting concrete grid in front of a recessed wall.
 *
 * The wall behind is the mass itself, so nothing here has to be subtracted: piers and
 * spandrel bands are laid over it at `out = 0..depth`, and each pane of glass sits just proud
 * of the wall, well inside the grid. Seen from the street the openings are holes with a dark
 * pane at the back of them, which is what a facade actually looks like.
 */
/**
 * The facade rhythm each landmark is drawn to, and the number a reference photograph is
 * measured against in `scripts/geometry/measure-references.py`. `bays` is the count of window
 * columns on the elevation the reference looks at; `lights` is how many panes sit inside each
 * bay. `pitch = bays × lights` is what a photograph actually resolves, which is why Kencom's
 * pitch is 24 and not 12.
 *
 * This table is the single source of truth: the models read their bay counts from it, and
 * `docs/environment/reference/metrics/metrics.json` records what the images say. The test in
 * `landmarks.test.ts` fails if the two drift apart, so changing a facade means re-measuring
 * the reference rather than editing a comment.
 */
export const FACADE_PITCH: Record<string, { bays: number; lights: number; across: number }> = {
  // The Archives band runs the full width, one light per bay.
  archives: { bays: 12, lights: 1, across: 1 },
  // Kencom's recesses are paired.
  kencom: { bays: 12, lights: 2, across: 1 },
  // Teleposta: five strip bays on each of two slabs; the measurement covers one slab.
  teleposta: { bays: 5, lights: 1, across: 1 },
  // Anniversary Towers: four piers a tower, three lights behind each, two towers.
  anniversaryTowers: { bays: 4, lights: 3, across: 2 },
  // ICEA and the Hilton are not measurable: the pack holds sheets for them but no licensed
  // photograph. Their counts stay as designed, and metrics.json says so.
  icea: { bays: 9, lights: 1, across: 1 },
  hilton: { bays: 0, lights: 0, across: 0 },
}

/** What the measured pitch of a facade should come to, in panes across the photographed width. */
export function modelledPitch(kind: keyof typeof FACADE_PITCH | string): number {
  const spec = FACADE_PITCH[kind]
  return spec ? spec.bays * spec.lights * spec.across : 0
}

function facadeGrid(b: Lathe, face: Face, spec: FacadeSpec): void {
  const seed = spec.seed ?? 0
  const span = spec.to - spec.from
  const bayW = span / spec.bays
  const storeyH = (spec.top - spec.base) / spec.storeys
  const pierW = Math.max(0.35, bayW * (spec.pier ?? 0.3))
  let bandH = Math.max(0.3, storeyH * (spec.band ?? 0.3))
  const { frame, glass } = spec
  const mid = (spec.from + spec.to) / 2
  const height = spec.top - spec.base

  // Piers, standing proud of the wall along the whole height of the elevation.
  for (let i = 0; i <= spec.bays; i++) {
    const along = spec.from + bayW * i
    b.box(
      onFace(face, along, spec.base + height / 2, spec.depth / 2),
      across(face, pierW, height, spec.depth),
      frame,
      0,
      seed,
    )
  }
  // Spandrel bands at every floor line, tying the piers together. A band is centred on the
  // floor line, so the lowest one is lifted clear of the pavement: on a plot whose mapped
  // height is a placeholder, an unclamped band half as tall as a storey would sink below
  // ground and the model would float once the collision mesh is built.
  bandH = Math.min(bandH, storeyH * 0.45)
  for (let j = 0; j <= spec.storeys; j++) {
    const y = Math.max(bandH / 2, spec.base + storeyH * j)
    b.box(
      onFace(face, mid, y, spec.depth / 2),
      across(face, span, bandH, spec.depth),
      frame,
      0,
      seed,
    )
  }

  const paneW = bayW - pierW
  const paneH = storeyH - bandH
  const lights = Math.max(1, Math.round(spec.mullion ?? 1))
  const barW = Math.min(0.34, paneW * 0.12)
  const lightW = (paneW - barW * (lights - 1)) / lights
  for (let i = 0; i < spec.bays; i++) {
    const along = spec.from + bayW * (i + 0.5)
    if (spec.strip) {
      b.box(
        onFace(face, along, spec.base + height / 2, 0.09),
        across(face, paneW, height - bandH, 0.16),
        glass,
        2,
        seed,
      )
      for (let k = 1; k < lights; k++) {
        const offset = -paneW / 2 + (paneW * k) / lights
        b.box(
          onFace(face, along + offset, spec.base + height / 2, spec.depth * 0.62),
          across(face, barW, height - bandH, spec.depth * 0.8),
          frame,
          0,
          seed,
        )
      }
      continue
    }
    for (let j = 0; j < spec.storeys; j++) {
      const y = spec.base + storeyH * (j + 0.5)
      const arched = spec.head && (face.elevation === 'front' || face.elevation === 'back')
      // Half the light's width is a true semicircular head; capped so a squat storey cannot
      // swallow the whole opening.
      const radius = Math.min(lightW / 2, paneH * 0.45)
      for (let k = 0; k < lights; k++) {
        const offset = -paneW / 2 + lightW / 2 + (lightW + barW) * k
        if (arched) {
          // A round-headed light: the rectangle stops where the arc springs, and the fan closes
          // the top. Behind it is wall, so the opening silhouette reads as an arch — which is the
          // one thing the cuboid version could not do and the reason this pass exists.
          const cz = face.elevation === 'front' ? face.at + 0.12 : -(face.at + 0.12)
          b.archOpening(
            along + offset,
            cz,
            radius,
            y - paneH / 2,
            y + paneH / 2 - radius,
            glass,
            1,
            0,
            seed,
          )
        } else {
          b.box(
            onFace(face, along + offset, y, 0.1),
            across(face, lightW, paneH, 0.18),
            glass,
            0,
            seed,
          )
        }
      }
      for (let k = 1; k < lights; k++) {
        const offset = -paneW / 2 + (paneW * k) / lights
        const barH = arched ? paneH - radius : paneH
        const barY = arched ? y - radius / 2 : y
        b.box(
          onFace(face, offset + along, barY, spec.depth * 0.55),
          across(face, barW, barH, spec.depth * 0.7),
          frame,
          0,
          seed,
        )
      }
      if (spec.sill) {
        b.box(
          onFace(face, along, y - paneH / 2 - 0.06, spec.depth * 0.72),
          across(face, paneW * 1.16, 0.2, spec.depth * 0.5),
          spec.sill,
          0,
          seed,
        )
      }
      // The head detail, on the elevation the arc primitive can be swept across.
      if (spec.head && (face.elevation === 'front' || face.elevation === 'back')) {
        // The impost: the ledge the arch springs from, carried across the bay. It has to sit on
        // the springing line, not on the top of the opening — a band drawn at the crown caps the
        // arc in wall colour and the head reads flat, which is what the first version of this did.
        b.box(
          onFace(face, along, y + paneH / 2 - radius + 0.08, spec.depth * 0.36),
          across(face, paneW * 1.08, 0.18, spec.depth * 0.72),
          frame,
          0,
          seed,
        )
      } else if (spec.head) {
        // An end elevation: the arc primitive spans local x, so a head here would be turned the
        // wrong way round. Square-headed bays are what the building shows on its returns anyway.
        const r = Math.min(paneW * 0.45, paneH * 0.3)
        for (const side of [-1, 1]) {
          b.box(
            onFace(face, along + side * (paneW / 2 - r / 2), y + paneH / 2 - r / 2, 0.12),
            across(face, r, r, 0.24),
            frame,
            0,
            seed,
            side * 0.785,
          )
        }
      }
    }
  }
}

/**
 * A column that is round, tapered, and has a base and a capital — the three things that make
 * a column read as a column from across a road. Reused for porticoes and colonnades.
 */
function column(
  b: Lathe,
  x: number,
  z: number,
  base: number,
  top: number,
  radius: number,
  colour: RGB,
  seed = 0,
): void {
  b.lathe(
    x,
    z,
    [
      [radius * 1.42, base],
      [radius * 1.42, base + 0.42],
      [radius * 1.16, base + 0.78],
      [radius, base + 1.05],
      [radius * 0.93, top - 0.85],
      [radius * 1.16, top - 0.42],
      [radius * 1.42, top - 0.1],
      [radius * 1.42, top],
    ],
    colour,
    { segments: 12, facade: 0, seed },
  )
}

/** A run of railing: two rails and a post every metre or so. Balconies and boundary walls. */
function railing(
  b: Lathe,
  face: Face,
  from: number,
  to: number,
  y: number,
  rise: number,
  out: number,
  colour: RGB,
  seed = 0,
): void {
  const span = to - from
  const mid = (from + to) / 2
  b.box(onFace(face, mid, y + rise, out), across(face, span, 0.14, 0.14), colour, 0, seed)
  b.box(onFace(face, mid, y + rise * 0.5, out), across(face, span, 0.09, 0.09), colour, 0, seed)
  const posts = Math.max(2, Math.round(span / 1.5))
  for (let i = 0; i <= posts; i++) {
    const along = from + (span * i) / posts
    b.box(onFace(face, along, y + rise / 2, out), across(face, 0.1, rise, 0.1), colour, 0, seed)
  }
}

/** Corner quoins: alternating blocks, the oldest way there is of saying "this end is solid". */
function quoins(
  b: Lathe,
  x: number,
  z: number,
  from: number,
  to: number,
  out: number,
  colour: RGB,
  seed = 0,
): void {
  const rows = Math.max(3, Math.round((to - from) / 1.5))
  for (let i = 0; i < rows; i++) {
    const y = from + ((to - from) * (i + 0.5)) / rows
    const w = i % 2 ? out * 0.68 : out
    b.box([x, y, z], [w, (to - from) / rows - 0.08, out], colour, 0, seed)
  }
}

/** A roof clutter line: tanks, plant and aerials, from the reference rooftop views. */
function rooftopPlant(
  b: Lathe,
  y: number,
  spots: readonly (readonly [number, number, number, number, number])[],
  colour: RGB,
  seed = 0,
): void {
  for (const [x, z, w, d, h] of spots) {
    b.box([x, y + h / 2, z], [w, h, d], colour, 0, seed)
  }
}

/**
 * The Kenya National Archives, from the verified front photograph.
 *
 * The building is a symmetrical two-storey cream block with a portico of six tall
 * **red-brown** columns across the middle bays, a row of closely spaced rectangular windows
 * along the whole upper floor, a heavy cornice with an ochre dentil band under it, and a
 * plain attic wall rising above the roofline with a mast at the centre. End bays are
 * pilastered and carry tall narrow windows, three of them with small iron balconies.
 *
 * None of that is a box, and none of it was in the extrusion: no arcade, no maroon columns,
 * no attic, no cornice band. The lettering on the entablature and the national emblem behind
 * the columns are deliberately absent — no real text, no state badge, no logos.
 *
 * The footprint, its position and its bearing come from the map and are untouched. The portico
 * faces the long elevation, which is the face a player walking up from Moi Avenue sees.
 */
export function archives(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  // Shoulders: the portico, steps and quoins all stand off the mass, so the mass itself is
  // built narrower than the plot. Nothing here may reach past the mapped outline.
  const U = f.halfU * 0.86
  const V = f.halfV * 0.72
  const wall = hex('#c9b58a')
  const stone = hex('#dccfa9')
  const shade = hex('#b9a97f')
  const ochre = hex('#c8963c')
  const maroon = hex('#8a4c43')
  const dark = hex('#3a352c')
  const iron = hex('#2f3234')
  const seed = 0.5

  // Storey heights read off the photograph: a tall ground floor, a shorter upper floor, a
  // deep cornice, then the attic wall. OSM's 7.6 m is the ground floor alone.
  const ground = Math.max(5.0, plot.height * 0.66)
  const spring = ground + Math.max(3.6, plot.height * 0.47)
  const cornice = spring + 0.95
  const attic = cornice + Math.max(1.7, plot.height * 0.2)

  // The block, its plinth, and the cornice that caps it.
  b.box([0, attic / 2, 0], [U * 2, attic, V * 2], wall, 0, seed)
  b.box([0, 0.22, 0], [U * 2.1, 0.45, V * 2.1], stone, 0, seed)
  // Attic: a plain panel wall, slightly inset, exactly as the photograph shows it.
  b.box([0, attic + 0.12, 0], [U * 1.86, 0.5, V * 1.86], stone, 0, seed)
  b.box([0, cornice + 0.18, 0], [U * 2.14, 0.55, V * 2.14], stone, 0, seed)
  // The ochre dentil band the front view reads as a warm line under the cornice.
  b.box([0, cornice - 0.42, V + 0.1], [U * 2.02, 0.34, 0.5], ochre, 0, seed)

  const front: Face = { elevation: 'front', at: V }
  const left: Face = { elevation: 'left', at: U }
  const right: Face = { elevation: 'right', at: U }

  // Both long elevations are articulated. The rear of this block faces the other street and
  // the player walks past it too, and a blank cream wall on one side is the exact mistake the
  // baseline screenshots recorded.
  const back: Face = { elevation: 'back', at: V }
  for (const face of [front, back]) {
    // Upper floor across the whole width: the row of closely spaced windows with cream
    // surrounds. The count comes from FACADE_PITCH, which the reference photograph is measured
    // against — the first pass guessed nine and the photo says twelve or thirteen.
    facadeGrid(b, face, {
      from: -U * 0.92,
      to: U * 0.92,
      base: ground + 0.5,
      top: cornice - 0.75,
      bays: FACADE_PITCH.archives.bays,
      storeys: 1,
      depth: 0.34,
      pier: 0.3,
      band: 0.16,
      frame: stone,
      glass: dark,
      sill: shade,
      seed,
    })
    // Ground floor, left and right of the portico: tall windows, one per bay.
    for (const side of [-1, 1]) {
      facadeGrid(b, face, {
        from: side > 0 ? U * 0.34 : -U * 0.94,
        to: side > 0 ? U * 0.94 : -U * 0.34,
        base: 0.9,
        top: ground - 0.35,
        bays: 4,
        storeys: 1,
        depth: 0.3,
        pier: 0.34,
        band: 0.14,
        frame: stone,
        glass: dark,
        sill: shade,
        seed,
      })
    }
    // The centre of the elevation the portico does *not* stand on is the one patch of wall a
    // player walks past from the car park, and in the first pass it was bare. The rear wing of
    // a colonial block is not blank: it carries a service bay, a hooded door and the same
    // window rhythm, so it is drawn here as the plain back of the building — narrower bays,
    // no columns, no colour.
    if (face.elevation === 'front') {
      facadeGrid(b, face, {
        from: -U * 0.3,
        to: U * 0.3,
        base: 0.9,
        top: ground - 0.35,
        bays: 3,
        storeys: 1,
        depth: 0.26,
        pier: 0.34,
        band: 0.14,
        frame: stone,
        glass: dark,
        sill: shade,
        seed,
      })
      b.box(
        [0, (ground + spring) / 2 - 0.3, V + 0.25],
        [U * 0.66, spring - ground - 0.2, 0.5],
        wall,
        0,
        seed,
      )
      b.box([0, ground - 0.9, V + 0.4], [2.4, 1.8, 0.4], dark, 0, seed)
      b.box([0, ground + 0.15, V + 0.42], [U * 0.74, 0.4, 0.85], stone, 0, seed)
      b.box([0, 0.3, V + 0.35], [U * 0.8, 0.6, 0.7], stone, 0, seed)
      facadeGrid(b, face, {
        from: -U * 0.26,
        to: U * 0.26,
        base: ground + 0.6,
        top: spring - 0.2,
        bays: 3,
        storeys: 1,
        depth: 0.22,
        pier: 0.3,
        band: 0.12,
        frame: stone,
        glass: dark,
        seed,
      })
    }
    // The iron balconies the photograph's end bays carry: a slab, a rail, and the shadow line
    // they throw across the wall behind them.
    const rail: Face = { elevation: face.elevation, at: V + 0.62 }
    for (const x of [-U * 0.86, U * 0.86]) {
      const proud = face.elevation === 'front' ? 0.42 : -0.42
      b.box([x, ground - 0.25, face.at + proud], [2.1, 0.2, 0.85], stone, 0, seed)
      railing(b, rail, x - 0.95, x + 0.95, ground - 0.15, 0.85, 0, iron, seed)
    }
  }

  // End bays: pilasters and quoins, so the gables are not blank either.
  for (const side of [-1, 1]) {
    const x = side * U
    quoins(b, x, V * 0.985, 0.5, cornice - 0.3, 0.9, stone, seed)
    quoins(b, x, -V * 0.985, 0.5, cornice - 0.3, 0.9, stone, seed)
    for (const sz of [-0.55, 0.55]) {
      b.box(
        [x + side * 0.16, (ground + spring) / 2, sz * V],
        [0.3, spring - ground - 1.2, 0.9],
        dark,
        0,
        seed,
      )
      b.box([x + side * 0.22, ground - 0.15, sz * V], [0.6, 0.22, 1.6], stone, 0, seed)
    }
    facadeGrid(b, side > 0 ? right : left, {
      from: -V * 0.72,
      to: V * 0.72,
      base: 0.9,
      top: cornice - 0.75,
      bays: 3,
      storeys: 2,
      depth: 0.28,
      pier: 0.3,
      band: 0.22,
      frame: stone,
      glass: dark,
      seed,
    })
  }

  // The portico, on the elevation the game teleports the player onto: the Moi Avenue side,
  // which is the face the standing capture angle looks at. A shallow projecting bay, six
  // red-brown columns on a plinth course, an entablature, and a wall of tall glass behind.
  const portico = U * 0.62
  const side = -1 // local -z: the east-facing frontage
  const porch = side * (V + 1.7)
  const mid = (V + porch) / 2
  b.box(
    [0, (cornice + 0.5) / 2, mid - side * 0.2],
    [portico * 1.06, cornice + 0.5, porch - V],
    wall,
    0,
    seed,
  )
  for (let i = 0; i < 6; i++) {
    const x = -portico / 2 + (portico * (i + 0.5)) / 6
    column(b, x, porch, 0.55, cornice - 0.6, Math.max(0.42, portico * 0.03), maroon, seed)
  }
  b.box([0, 0.42, mid], [portico * 1.14, 0.85, porch - V + 0.5], stone, 0, seed)
  b.box([0, cornice - 0.2, mid], [portico * 1.16, 0.8, porch - V + 0.7], stone, 0, seed)
  b.box([0, cornice + 0.42, mid], [portico * 1.08, 0.5, porch - V + 0.35], shade, 0, seed)
  b.box([0, cornice + 0.82, mid], [portico * 1.14, 0.4, porch - V + 0.55], stone, 0, seed)
  // Behind the columns the entrance hall reads almost entirely as glass, with a doorway in the
  // middle and a blank panel over it — no emblem, no lettering.
  for (let i = 0; i < 5; i++) {
    const x = -portico / 2 + (portico * (i + 0.5)) / 5
    if (i === 2) continue
    b.box(
      [x, (1.1 + cornice - 1.15) / 2, porch + side * -0.5],
      [portico * 0.15, cornice - 2.25, 0.34],
      dark,
      0,
      seed,
    )
  }
  b.box(
    [0, ground * 0.44, porch - side * 0.52],
    [portico * 0.16, ground * 0.88, 0.3],
    iron,
    0,
    seed,
  )
  b.box(
    [0, ground + 1.1, porch - side * 0.52],
    [portico * 0.17, spring - ground - 2.6, 0.3],
    dark,
    0,
    seed,
  )
  b.box([0, cornice - 2.0, porch - side * 0.56], [portico * 0.34, 1.3, 0.26], shade, 0, seed)

  // Steps from the pavement up to the portico, three deep.
  for (let i = 0; i < 3; i++) {
    b.box(
      [0, 0.16 + i * 0.15, porch + side * (1.05 - i * 0.42)],
      [portico * 0.92 - i * 0.9, 0.32, 0.44],
      stone,
      0,
      seed,
    )
  }
  for (const x of [-portico * 0.42, portico * 0.42]) {
    b.box([x, 0.9, porch + side * 0.9], [1.1, 1.8, 1.1], stone, 0, seed)
  }

  // The mast and a little roof plant, from the verified front view. No flag, no insignia.
  b.box([0, attic + 2.1, 0], [0.2, 4.2, 0.2], stone, 0, seed)
  b.box([0, attic + 4.0, 0], [0.9, 0.12, 0.12], shade, 0, seed)
  rooftopPlant(
    b,
    attic,
    [
      [U * 0.6, -V * 0.3, 2.6, 1.8, 1.0],
      [-U * 0.62, V * 0.2, 2.0, 1.5, 0.8],
      [U * 0.15, -V * 0.55, 1.6, 1.2, 1.4],
    ],
    shade,
    seed,
  )

  return orient(b.finish(), f)
}

// The CBD landmarks below are read from the reference pack, and every one of
// them is built with relief: a facade grid in front of the wall, columns that stand
// proud of it, cornices that cast a line. See MODELLING.md in docs/environment.

/**
 * Nairobi's central railway station: a long, low building with a big arched trainshed and a
 * platform canopy running out behind it. The map has it 144 m by 85 m at 9 m high, which is
 * the footprint of the whole station, so the model fills it with a shed and a canopy rather
 * than pretending the whole thing is a 9 m block.
 */
export function railwayStation(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const W = Math.max(20, plot.radius * 2.0)
  const D = Math.max(14, plot.radius * 1.2)
  const H = Math.max(8, plot.height)
  const wall = hex('#d2c7b0')
  const stone = hex('#b8ab92')
  const steel = hex('#6d6f6a')
  const glass = hex('#8ea0a4')
  const platform = hex('#9a958a')

  // The main block, and its cornice.
  b.box([0, H * 0.5, 0], [W * 0.62, H, D], wall, 1, 0.6)
  b.box([0, H * 0.97, 0], [W * 0.64, H * 0.08, D * 1.04], stone, 0, 0.6)

  // The entrance: a tall arched portico on the front, which is the part people know.
  const front = D / 2
  b.box([0, H * 0.42, front + 0.6], [W * 0.2, H * 0.84, 1.4], stone, 1, 0.6)
  for (const side of [-1, 1]) {
    b.box([side * W * 0.075, H * 0.3, front + 1.2], [W * 0.035, H * 0.6, 1.2], wall, 0, 0.6)
  }

  // The trainshed behind: an arched roof over the tracks, running the length of the plot.
  // An arch is not a lathe: use the vault builder, which knows about crossing the axis.
  const shedX = -W * 0.16
  const shedWidth = W * 0.3
  b.arch(shedX, 0, shedWidth * 0.5, H, shedWidth * 0.42, D * 0.94, steel, {
    steps: 12,
    facade: 3,
    seed: 0.6,
  })
  // Standing walls under the springing of the vault, at the platform edge.
  for (const side of [-1, 1]) {
    b.box([shedX + side * shedWidth * 0.5, H * 0.5, 0], [0.6, H, D * 0.94], steel, 3, 0.6)
  }
  // Glazing along the crown, where the light comes in.
  b.box([shedX, H + shedWidth * 0.42 + 0.15, 0], [shedWidth * 0.5, 0.3, D * 0.9], glass, 0, 0.6)

  // The platform canopy: a flat slab on columns down one side.
  const canopyX = W * 0.3
  const canopy = H * 0.78
  b.box([canopyX, canopy, 0], [W * 0.24, 0.4, D * 0.92], steel, 0, 0.6)
  for (let i = -3; i <= 3; i++) {
    b.box([canopyX, canopy * 0.5, (i / 3) * D * 0.4], [0.4, canopy, 0.4], steel, 0, 0.6)
  }
  // The island platform under it.
  b.box([canopyX, 0.25, 0], [W * 0.24, 0.5, D * 0.92], platform, 0, 0.6)

  return b.finish()
}

// ------------------------------------------------------------------ their own axes

/**
 * A landmark's own axes, read from the footprint the map gave it.
 *
 * The CBD landmarks are slabs and drums standing on angled blocks: Kencom runs along its
 * wedge at a bearing, the Archives sits between Moi Avenue and Tom Mboya Street. Extruding
 * a footprint handles that automatically; a hand-built model has to be told, or its front
 * door ends up facing a side street. So every model here is drawn along the
 * minimum-area rectangle around its mapped outline, then turned back to true north.
 */
export interface Frame {
  /** Rotation of the model's local x axis, in the same convention as `Lathe.box`'s yaw. */
  yaw: number
  /** Half the footprint along the model's local x, metres. */
  halfU: number
  /** Half the footprint along the model's local z, metres. */
  halfV: number
  /** Where the rectangle's centre sits relative to the plot's own centre. */
  ox: number
  oz: number
}

function squareFrame(plot: Plot): Frame {
  const side = plot.radius / Math.SQRT2
  return { yaw: 0, halfU: side, halfV: side, ox: 0, oz: 0 }
}

/** The model axes of a plot: its mapped outline if we have one, otherwise a square. */
export function frameOf(plot: Plot): Frame {
  const ring = plot.ring
  if (!ring || ring.length < 8) return squareFrame(plot)
  const n = ring.length / 2
  let best:
    | {
        area: number
        yaw: number
        halfU: number
        halfV: number
        ux: number
        uz: number
        cu: number
        cv: number
      }
    | undefined
  for (let i = 0; i < n; i++) {
    const ax = ring[i * 2]
    const az = ring[i * 2 + 1]
    const j = ((i + 1) % n) * 2
    const dx = ring[j] - ax
    const dz = ring[j + 1] - az
    const length = Math.hypot(dx, dz)
    if (length < 1e-4) continue
    const ux = dx / length
    const uz = dz / length
    const vx = -uz
    const vz = ux
    let minU = Infinity
    let maxU = -Infinity
    let minV = Infinity
    let maxV = -Infinity
    for (let k = 0; k < n; k++) {
      const px = ring[k * 2]
      const pz = ring[k * 2 + 1]
      const u = px * ux + pz * uz
      const v = px * vx + pz * vz
      if (u < minU) minU = u
      if (u > maxU) maxU = u
      if (v < minV) minV = v
      if (v > maxV) maxV = v
    }
    const width = maxU - minU
    const depth = maxV - minV
    if (!best || width * depth < best.area) {
      best = {
        area: width * depth,
        // local x -> u, local z -> v, matching Lathe.box's yaw convention.
        yaw: Math.atan2(-uz, ux),
        halfU: width / 2,
        halfV: depth / 2,
        ux,
        uz,
        cu: (minU + maxU) / 2,
        cv: (minV + maxV) / 2,
      }
    }
  }
  if (!best) return squareFrame(plot)
  // Local x is always the long axis. A model is drawn with its main elevation facing +z and
  // its detail running along x, so a plot that came out of the ring search the other way
  // round would give a 100 m-long Kencom 48 m of facade and 100 m of blank wall.
  const long = Math.max(best.halfU, best.halfV)
  const short = Math.min(best.halfU, best.halfV)
  const swapped = best.halfV > best.halfU
  // Rotating the u axis by a quarter turn: u' = v = (-uz, ux), and v' = -u.
  const ax = swapped ? -best.uz : best.ux
  const az = swapped ? best.ux : best.uz
  const cu = swapped ? best.cv : best.cu
  const cv = swapped ? -best.cu : best.cv
  const cx = cu * ax + cv * -az
  const cz = cu * az + cv * ax
  return { yaw: Math.atan2(-az, ax), halfU: long, halfV: short, ox: cx - plot.x, oz: cz - plot.z }
}

/** Turn a model drawn along its own axes back into world space. */
function orient(mesh: LandmarkMesh, frame: Frame): LandmarkMesh {
  if (frame.yaw === 0 && frame.ox === 0 && frame.oz === 0) return mesh
  const cos = Math.cos(frame.yaw)
  const sin = Math.sin(frame.yaw)
  const positions = new Float32Array(mesh.positions.length)
  const normals = new Float32Array(mesh.normals.length)
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i]
    const z = mesh.positions[i + 2]
    positions[i] = x * cos + z * sin + frame.ox
    positions[i + 1] = mesh.positions[i + 1] // height is not rotated: y stays y
    positions[i + 2] = -x * sin + z * cos + frame.oz
    const nx = mesh.normals[i]
    const nz = mesh.normals[i + 2]
    normals[i] = nx * cos + nz * sin
    normals[i + 1] = mesh.normals[i + 1]
    normals[i + 2] = -nx * sin + nz * cos
  }
  return { ...mesh, positions, normals }
}

/**
 * Kencom House: the butter-cream slab where Kenyatta Avenue, Moi Avenue and Moktar Dendy
 * meet, with the busiest matatu stage in town underneath it.
 *
 * The photograph is not a box. Two tall end blocks with chamfered parapets rise above a long
 * slab whose whole face is a grid of deep, **round-headed** recesses — thirteen columns of
 * them, in cream frames, holding dark green-grey glass. Between the end blocks the slab steps
 * down; the ends carry vertical stacks of small square windows and a thicket of aerials.
 *
 * So the massing is built as: a wide two-storey base, a long slab with a round-headed grid
 * facade on the street elevation, two taller end towers with cut corners, and a recessed link
 * between. Signage is not reproduced — the sheet asks for invented signs only.
 */
export function kencom(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  // The long axis of the plot is local x, so the detailed elevations face +z and -z.
  const U = f.halfU * 0.82
  const V = f.halfV * 0.76
  const wall = hex('#c8ae74')
  const frame = hex('#dbc99f')
  const shade = hex('#a68d5b')
  const dark = hex('#2f3a38')
  const base = hex('#7d7157')
  const seed = 0.22
  const H = Math.max(30, plot.height)

  // Only the two long elevations are named here. The ends are not at U: the end pavilions
  // stand past the slab, so each one gets its own face at the plane of its own tower.
  const front: Face = { elevation: 'front', at: V }
  const back: Face = { elevation: 'back', at: V }

  // The base: a wider, darker plinth the slab stands on, with the shop line set into it.
  b.box([0, 2.7, 0], [U * 2.06, 5.4, V * 2.12], base, 0, seed)
  b.box([0, 5.55, 0], [U * 2.1, 0.5, V * 2.16], shade, 0, seed)
  // Ground-floor shopfronts: a run of dark glass between short piers, the height of a shop
  // rather than of the whole podium, so the base reads as a plinth with doors in it. Note the
  // plane: the plinth is wider than the slab above it, and a facade drawn on the *slab's*
  // face ends up inside the plinth box — which is why the first version showed a blank olive
  // wall at street level from the Kencom stage.
  const plinth: Face = { elevation: 'front', at: V * 1.06 }
  const plinthBack: Face = { elevation: 'back', at: V * 1.06 }
  for (const face of [plinth, plinthBack]) {
    for (let i = 0; i < 9; i++) {
      const along = -U * 0.86 + (U * 1.72 * i) / 8
      b.box(onFace(face, along, 2.05, 0.26), across(face, U * 0.15, 2.5, 0.55), dark, 0, seed)
      b.box(onFace(face, along, 3.55, 0.14), across(face, U * 0.19, 0.35, 0.3), frame, 0, seed)
    }
    b.box(onFace(face, 0, 5.35, 0.1), across(face, U * 2.08, 0.45, 0.4), frame, 0, seed)
  }

  // The slab.
  b.box([0, (5.6 + H) / 2, 0], [U * 1.94, H - 5.6, V * 1.9], wall, 0, seed)

  // The street elevation: twelve bays of round-headed recesses over six visible storeys.
  facadeGrid(b, front, {
    from: -U * 0.88,
    to: U * 0.88,
    base: 7.4,
    top: H - 1.2,
    bays: FACADE_PITCH.kencom.bays,
    storeys: 6,
    depth: 0.62,
    pier: 0.3,
    band: 0.3,
    head: true,
    mullion: FACADE_PITCH.kencom.lights,
    frame,
    glass: dark,
    seed,
  })
  // The back is a service elevation: fins and continuous strip glazing, which is cheaper and
  // is what the rear of this building actually looks like.
  facadeGrid(b, back, {
    from: -U * 0.88,
    to: U * 0.88,
    base: 7.4,
    top: H - 1.4,
    bays: 10,
    storeys: 6,
    depth: 0.42,
    pier: 0.26,
    band: 0.24,
    strip: true,
    frame,
    glass: dark,
    seed,
  })

  // The two end towers, taller than the slab, with cut corners and vertical stacks of small
  // windows. Their parapets step: high at the outer corner, low at the inner.
  for (const side of [-1, 1]) {
    const x = side * U * 0.9
    const top = H + 4.4
    b.box([x, (5.6 + top) / 2, 0], [U * 0.19, top - 5.6, V * 1.78], wall, 0, seed)
    // A chamfered corner: a slab turned 45 degrees at the outward end, which is how the
    // photograph's angled shoulder reads. Sized by its diagonal, because a rotated box
    // reaches further than its own width — the outline test will not let it overshoot.
    b.box(
      [x + side * U * 0.02, (5.6 + top) / 2, -V * 0.52],
      [U * 0.14, top - 5.6, V * 0.5],
      wall,
      0,
      seed,
      side * 0.785,
    )
    // Stepped parapet: an outer wall, a lower inner wall, and a cap band.
    b.box([x + side * U * 0.02, top + 0.45, 0], [U * 0.22, 0.9, V * 1.7], frame, 0, seed)
    b.box([x - side * U * 0.08, top - 0.4, 0], [U * 0.14, 0.8, V * 1.5], frame, 0, seed)
    // Two narrow stacks of punched windows on the outward-facing cheek, drawn on the tower's
    // own plane. The tower stands past the end of the slab, so a facade built at the plot's
    // half-width ends up buried inside the mass — which is how this elevation came to be a
    // blank cream wall in the Kencom stage view.
    const cheek: Face = { elevation: side > 0 ? 'right' : 'left', at: U * 1.05 }
    facadeGrid(b, cheek, {
      from: -V * 0.66,
      to: V * 0.66,
      base: 8,
      top: top - 1.4,
      bays: 3,
      storeys: 8,
      depth: 0.4,
      pier: 0.3,
      band: 0.26,
      frame,
      glass: dark,
      seed,
    })
    // Aerials and a mast: the thing that puts Kencom on the skyline.
    for (let i = 0; i < 4; i++) {
      const z = -V * 0.5 + (V * i) / 3
      b.box([x, top + 3.1, z], [0.16, 5.4, 0.16], dark, 0, seed)
    }
    b.box([x, top + 6.2, -V * 0.5], [0.2, 2.4, 0.2], shade, 0, seed)
    b.box([x, top + 1.5, V * 0.4], [U * 0.1, 1.4, V * 0.3], shade, 0, seed)
  }

  // The recessed link between the slab and the towers, and plant on the roof.
  b.box([0, H + 1.1, 0], [U * 1.1, 2.2, V * 1.1], frame, 0, seed)
  rooftopPlant(
    b,
    H,
    [
      [-U * 0.35, -V * 0.3, 4.5, 3, 1.6],
      [U * 0.4, V * 0.25, 3.4, 2.4, 1.2],
      [0, -V * 0.55, 6, 2.2, 1.0],
    ],
    shade,
    seed,
  )
  // The plinth's end faces: pilasters and a doorway, so the end of the block a player walks
  // up to is not a blank wall.
  for (const side of [-1, 1]) {
    const end: Face = { elevation: side > 0 ? 'right' : 'left', at: U * 1.03 }
    for (let i = 0; i < 4; i++) {
      const along = -V * 0.75 + (V * 1.5 * (i + 0.5)) / 4
      b.box(onFace(end, along, 2.2, 0.26), across(end, V * 0.16, 2.6, 0.5), dark, 0, seed)
      b.box(onFace(end, along, 4.3, 0.16), across(end, V * 0.22, 0.4, 0.32), frame, 0, seed)
    }
    b.box(onFace(end, 0, 2.9, 0.1), across(end, V * 1.7, 5.2, 0.2), base, 0, seed)
  }
  // A parapet band tying the slab roof line together, inside the outline.
  b.box([0, H + 0.3, 0], [U * 1.86, 0.6, V * 1.72], frame, 0, seed)

  return orient(b.finish(), f)
}

/**
 * The Hilton: a round tower of continuous balcony bands standing on a low slab base.
 *
 * OSM puts this outline at 14.4 m, which is the old wing rather than the tower. The
 * reference describes a 17-floor drum, so the drum is built at ~62 m and the mapped outline
 * is left where the map put it. What the reference actually asks for is the *profile*: the
 * balconies project, so the silhouette is a stack of shallow steps, not a straight cylinder,
 * and the podium is wider than the tower it carries.
 */
export function hilton(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  // The reference drum is pale concrete with near-white balcony slabs. Left as a warm tan it
  // read as a second KICC tower from across the street, which is the one thing this building
  // must not do.
  const wall = hex('#cec3a6')
  const band = hex('#e0d6bc')
  const dark = hex('#2f4148')
  const podium = hex('#b3a88e')
  const roof = hex('#a89e86')
  const seed = 0.34
  const floors = 17
  const floorH = 3.4
  const drum = Math.min(f.halfU, f.halfV) * 0.62
  const base = 13.5
  const top = base + floors * floorH

  // The podium: a low slab across the outline, with a colonnade along the street.
  b.box([0, base / 2, -f.halfV * 0.18], [f.halfU * 1.7, base, f.halfV * 1.5], podium, 0, seed)
  b.box([0, base + 0.35, -f.halfV * 0.18], [f.halfU * 1.76, 0.7, f.halfV * 1.56], band, 0, seed)
  const face: Face = { elevation: 'front', at: f.halfV * 0.57 }
  facadeGrid(b, face, {
    from: -f.halfU * 0.78,
    to: f.halfU * 0.78,
    base: 1.1,
    top: base - 0.4,
    bays: 8,
    storeys: 3,
    depth: 0.4,
    pier: 0.26,
    band: 0.24,
    strip: true,
    frame: band,
    glass: dark,
    seed,
  })
  // Entrance canopy: a shallow disc on two columns at the foot of the tower. Bounded by the
  // outline, because the drum already fills most of it and a portico that crosses the mapped
  // edge would stand in the road.
  const canopyR = Math.min(7.5, (f.halfV - drum) * 0.55)
  const canopyZ = drum + canopyR * 0.55
  b.disc(0, 4.6, canopyZ, canopyR, band, 16)
  for (const x of [-drum * 0.5, drum * 0.5]) {
    b.box([x, 2.3, canopyZ], [0.5, 4.6, 0.5], podium, 0, seed)
  }

  // The drum. The profile zigzags at every floor line, which is what a stack of projecting
  // balcony slabs does to a silhouette: bands of concrete at the floor, glazing set back in
  // between. One lathe, no separate window geometry.
  // A zero-radius ring in the middle of a profile is a cone tip, and every band reaching it
  // collapses to nothing: the lathe only closes a shape when the *last* point is on the axis.
  // So the drum starts at the ground with a real radius and closes at the roof with a cap.
  const rings: [number, number][] = [
    [drum * 1.05, base - 6],
    [drum * 1.09, base],
  ]
  for (let i = 0; i < floors; i++) {
    const y = base + i * floorH
    const setBack = i >= floors - 2 ? 0.86 : 1
    rings.push(
      [drum * 1.1 * setBack, y + 0.3],
      [drum * 1.1 * setBack, y + 0.75],
      [drum * 0.92 * setBack, y + 0.95],
      [drum * 0.92 * setBack, y + floorH - 0.35],
    )
  }
  rings.push([drum * 0.8, top - 0.2], [drum * 0.8, top])
  b.lathe(0, 0, rings, wall, { segments: 20, facade: 2, seed, cap: true })
  // The crown: a parapet ring, a plant room and a mast.
  b.lathe(
    0,
    0,
    [
      [drum * 0.86, top],
      [drum * 0.86, top + 1.6],
      [drum * 0.78, top + 1.7],
      [drum * 0.78, top + 0.6],
    ],
    band,
    { segments: 20, facade: 0, seed },
  )
  b.box([0, top + 2.6, 0], [drum * 0.5, 2.2, drum * 0.5], roof, 0, seed)
  b.box([0, top + 6, 0], [0.3, 5, 0.3], roof, 0, seed)
  rooftopPlant(
    b,
    top,
    [
      [drum * 0.35, drum * 0.2, 2.2, 2.2, 1.4],
      [-drum * 0.3, -drum * 0.35, 2.6, 1.8, 1.1],
    ],
    roof,
    seed,
  )

  return orient(b.finish(), f)
}

/**
 * Teleposta Towers, on Kenyatta Avenue: twin pale-concrete slabs with a notch between them,
 * vertical fins of dark strip glazing, and a lattice communications mast standing in the
 * notch — which is the part of the skyline the photograph is really about.
 */
export function teleposta(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  const wall = hex('#c4b795')
  const fin = hex('#d5c9ab')
  const dark = hex('#2b3437')
  const base = hex('#9d9786')
  const steel = hex('#6b6f70')
  const seed = 0.61
  const H = Math.max(70, plot.height)
  const U = f.halfU * 0.9
  const V = f.halfV * 0.86

  // Podium across the whole outline, then two slabs standing in it with a gap.
  b.box([0, 7.5, 0], [U * 2, 15, V * 2], base, 0, seed)
  const slabW = U * 0.82
  const slabD = V * 0.9
  for (const side of [-1, 1]) {
    const x = side * U * 0.52
    b.box([x, (15 + H) / 2, 0], [slabW, H - 15, slabD], wall, 0, seed)
    // Fins and strip glazing on both long faces of each slab.
    for (const e of ['front', 'back'] as const) {
      const face: Face = { elevation: e, at: slabD / 2 }
      facadeGrid(b, face, {
        from: x - slabW / 2,
        to: x + slabW / 2,
        base: 16.5,
        top: H - 2.4,
        bays: FACADE_PITCH.teleposta.bays,
        storeys: 12,
        depth: 0.55,
        pier: 0.34,
        band: 0.1,
        strip: true,
        frame: fin,
        glass: dark,
        seed,
      })
    }
    // A set-back crown on each slab.
    b.box([x, H + 1.1, 0], [slabW * 0.86, 2.2, slabD * 0.86], fin, 0, seed)
    b.box([x, H + 2.9, 0], [slabW * 0.6, 1.6, slabD * 0.6], wall, 0, seed)
  }

  // The mast in the notch: four legs, braced bays, dish platforms and an aerial.
  const mastBase = 15
  const mastTop = H + 16
  const legs = [
    [-1.6, -1.6],
    [1.6, -1.6],
    [1.6, 1.6],
    [-1.6, 1.6],
  ]
  for (const [lx, lz] of legs) {
    b.box(
      [lx * 0.75, (mastBase + mastTop) / 2, lz * 0.75],
      [0.34, mastTop - mastBase, 0.34],
      steel,
      0,
      seed,
    )
  }
  const bays = 9
  for (let i = 0; i <= bays; i++) {
    const y = mastBase + ((mastTop - mastBase) * i) / bays
    const s = 1.6 * (1 - (i / bays) * 0.45)
    b.box([0, y, -s], [s * 2, 0.22, 0.22], steel, 0, seed)
    b.box([0, y, s], [s * 2, 0.22, 0.22], steel, 0, seed)
    b.box([-s, y, 0], [0.22, 0.22, s * 2], steel, 0, seed)
    b.box([s, y, 0], [0.22, 0.22, s * 2], steel, 0, seed)
  }
  b.disc(0, H + 4, 0, 2.6, steel, 12)
  b.box([0, mastTop + 4, 0], [0.24, 8, 0.24], steel, 0, seed)
  rooftopPlant(
    b,
    H + 2,
    [
      [U * 0.52, -V * 0.5, 3, 2.4, 1.4],
      [-U * 0.52, V * 0.5, 2.6, 2, 1.2],
    ],
    base,
    seed,
  )

  return orient(b.finish(), f)
}

/**
 * The ICEA Building: a concrete frame of square cells over blue-grey glass, with the top
 * storeys set back inside the frame. The reference asks for a grid, not scattered windows —
 * so the grid is geometry, and it runs the full height of the elevation.
 */
export function icea(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  const wall = hex('#c9c6ba')
  const frame = hex('#c6c2b0')
  const dark = hex('#3f5666')
  const deep = hex('#2e3d47')
  const crown = hex('#b0ada0')
  const seed = 0.47
  const H = Math.max(40, plot.height)
  const U = f.halfU * 0.88
  const V = f.halfV * 0.86

  b.box([0, H / 2, 0], [U * 2, H, V * 2], wall, 0, seed)
  for (const e of ['front', 'back'] as const) {
    const face: Face = { elevation: e, at: V }
    facadeGrid(b, face, {
      from: -U * 0.9,
      to: U * 0.9,
      base: 4.5,
      top: H - 3,
      bays: 9,
      storeys: 13,
      depth: 0.5,
      pier: 0.24,
      band: 0.16,
      strip: true,
      frame,
      glass: dark,
      seed,
    })
  }
  for (const e of ['left', 'right'] as const) {
    const face: Face = { elevation: e, at: U }
    facadeGrid(b, face, {
      from: -V * 0.85,
      to: V * 0.85,
      base: 4.5,
      top: H - 3,
      bays: 5,
      storeys: 13,
      depth: 0.42,
      pier: 0.26,
      band: 0.16,
      strip: true,
      frame,
      glass: dark,
      seed,
    })
  }
  // Podium, set-back crown and a mast, all from the sheet.
  b.box([0, 2.1, 0], [U * 2.1, 4.2, V * 2.1], crown, 0, seed)
  b.box([0, H - 0.6, 0], [U * 1.5, 2.4, V * 1.5], frame, 0, seed)
  b.box([0, H + 1.4, 0], [U * 0.8, 1.8, V * 0.8], wall, 0, seed)
  b.box([0, H + 5, 0], [0.3, 5.6, 0.3], deep, 0, seed)
  rooftopPlant(
    b,
    H - 1,
    [
      [U * 0.5, V * 0.4, 3.4, 2.6, 1.3],
      [-U * 0.55, -V * 0.4, 2.8, 2.2, 1.1],
    ],
    crown,
    seed,
  )

  return orient(b.finish(), f)
}

/**
 * Anniversary Towers: two tall slabs of tinted glass behind white vertical piers, joined by a
 * lower link, with a third block clad in brown mosaic fins. It is the trio of silhouettes —
 * tall, lower, tall — that makes this building readable from the park, so the three elements
 * are separate masses rather than one box with a line down it.
 */
export function anniversaryTowers(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  const pier = hex('#cbc6b0')
  const wall = hex('#b0a892')
  const glass = hex('#4f7488')
  const deep = hex('#3a5566')
  const mosaic = hex('#9b8a68')
  const seed = 0.73
  const H = Math.max(50, plot.height)
  const U = f.halfU * 0.9
  const V = f.halfV * 0.86

  // The three masses: full height, lower link, nearly full height.
  const slabs = [
    { x: -U * 0.62, top: H, w: U * 0.62, deep: V * 1.8, finish: pier, pane: glass },
    { x: 0, top: H * 0.72, w: U * 0.5, deep: V * 1.5, finish: wall, pane: deep },
    { x: U * 0.66, top: H * 0.92, w: U * 0.58, deep: V * 1.7, finish: mosaic, pane: glass },
  ]
  for (const slab of slabs) {
    b.box([slab.x, slab.top / 2, 0], [slab.w, slab.top, slab.deep], slab.finish, 0, seed)
    for (const e of ['front', 'back'] as const) {
      const face: Face = { elevation: e, at: slab.deep / 2 }
      facadeGrid(b, face, {
        from: slab.x - slab.w / 2,
        to: slab.x + slab.w / 2,
        base: 5.5,
        top: slab.top - 2.6,
        bays: FACADE_PITCH.anniversaryTowers.bays,
        // The reference photograph resolves about twenty-four vertical lines across the two
        // towers, not the eight piers the first version drew: Anniversary Towers is a curtain
        // wall with a mullion behind every pier. Three lights a bay is what the measurement
        // supports, and a mullion bar costs twelve triangles.
        mullion: FACADE_PITCH.anniversaryTowers.lights,
        storeys: Math.max(8, Math.round((slab.top - 8) / 3.2)),
        depth: 0.5,
        pier: 0.3,
        band: 0.12,
        strip: true,
        frame: slab.finish,
        glass: slab.pane,
        seed,
      })
    }
    // Shouldered caps: each slab finishes with a parapet and two solid pier heads.
    b.box([slab.x, slab.top + 0.6, 0], [slab.w * 1.04, 1.2, slab.deep * 1.04], pier, 0, seed)
    for (const s of [-1, 1]) {
      b.box(
        [slab.x + (s * slab.w) / 2, slab.top + 1.8, 0],
        [1.2, 1.6, slab.deep * 0.9],
        slab.finish,
        0,
        seed,
      )
    }
  }
  // Podium and canopy across the front of the link.
  b.box([0, 2.6, 0], [U * 2, 5.2, V * 1.9], wall, 0, seed)
  b.box([0, 5.4, V * 0.95], [U * 1.2, 0.5, V * 0.4], pier, 0, seed)
  rooftopPlant(
    b,
    H,
    [
      [-U * 0.62, 0, 3.6, 2.8, 1.5],
      [U * 0.66, -V * 0.4, 2.8, 2.2, 1.2],
    ],
    wall,
    seed,
  )
  b.box([-U * 0.62, H + 5.5, 0], [0.3, 6.4, 0.3], deep, 0, seed)

  return orient(b.finish(), f)
}
/**
 * Scale a mesh about its own centre so nothing reaches past `limit`. A landmark is a
 * composition of boxes and lathes, and each one adds a little overhang; rather than chase
 * every parapet and cornice by hand, the model is measured and, if it overruns, scaled to
 * fit. It is cheap and it cannot be wrong, which matters because an overhanging landmark
 * grows through whatever the map placed next door.
 */
export function fitToPlot(mesh: LandmarkMesh, limit: number): LandmarkMesh {
  let far = 0
  for (let i = 0; i < mesh.positions.length; i += 3) {
    far = Math.max(far, Math.hypot(mesh.positions[i], mesh.positions[i + 2]))
  }
  if (far <= limit * 1.001 || far === 0) return mesh
  const k = (limit / far) * 0.999
  const positions = new Float32Array(mesh.positions.length)
  for (let i = 0; i < mesh.positions.length; i += 3) {
    positions[i] = mesh.positions[i] * k
    // Height is left alone: a building that is too wide is too wide, not too short, and
    // squashing its height would make a tower into a shed.
    positions[i + 1] = mesh.positions[i + 1]
    positions[i + 2] = mesh.positions[i + 2] * k
  }
  return { ...mesh, positions }
}

/** A landmark's model, by the name the zone file gives the building. */
export type LandmarkKind =
  | 'kicc'
  | 'clockTower'
  | 'jamiaMosque'
  | 'archives'
  | 'railwayStation'
  | 'kencom'
  | 'hilton'
  | 'teleposta'
  | 'icea'
  | 'anniversaryTowers'

/** How a landmark is recognised in a zone file, and how big it really is. */
interface LandmarkDef {
  kind: LandmarkKind
  /** The building's mapped name, matched case-insensitively against this pattern. */
  match: RegExp
  /** The model's height as a fraction of the mapped one, when the map's height is wrong. */
  heightScale?: number
  build: (plot: Plot) => LandmarkMesh
}

/**
 * The register. Names are matched against the mapped building's name, which is how the
 * data already identifies these sites; nothing here depends on a footprint's shape, which
 * varies with how carefully somebody mapped it.
 *
 * The five CBD additions are the buildings the reference pack could actually verify from
 * the pavement — Kencom, the Hilton, Teleposta, ICEA and Anniversary Towers — plus the two
 * whose silhouettes define the skyline views from Uhuru Park and City Square. Anything
 * whose front, side and roof references are still search targets (Lonrho, whose OSM
 * footprint is a two-metre sliver, for one) stays an extruded footprint rather than a
 * guess: the model's shape is a citation too.
 */
export const LANDMARKS: readonly LandmarkDef[] = [
  { kind: 'archives', match: /^kenya national archives$/i, build: archives },
  { kind: 'railwayStation', match: /^nairobi central railway station$/i, build: railwayStation },
  // The map has the KICC tower, and also a separate low building and an amphitheatre
  // around it. Only the tower gets the model; the others keep their mapped footprints.
  // Both spellings, because the map uses both: the way that is the tower's own footprint is
  // named "Kenyatta International Confe**rence** Centre" and the crown stacked above it is
  // named "...Conve**ntion** Centre". Matching one spelling only meant the model was looked
  // for on a way that never stands on the ground, and so was never drawn at all.
  { kind: 'kicc', match: /^kenyatta international (convention|conference) centre$/i, build: kicc },
  { kind: 'clockTower', match: /^parliament clock tower$/i, build: clockTower },
  { kind: 'jamiaMosque', match: /^jamia mosque$/i, build: jamiaMosque },
  // Anchored, not a prefix match: the zone also has matatu stages named "Kencom"
  // and "Hilton", and a stage is not a building to model.
  { kind: 'kencom', match: /^ken ?com( house| building)?$/i, build: kencom },
  { kind: 'hilton', match: /^hilton( hotel| nairobi)?$/i, build: hilton },
  { kind: 'teleposta', match: /^teleposta towers$/i, build: teleposta },
  { kind: 'icea', match: /^icea building$/i, build: icea },
  { kind: 'anniversaryTowers', match: /^anniversary towers$/i, build: anniversaryTowers },
]

/** The landmark a building is, if it is one. */
export function landmarkFor(name: string | undefined): LandmarkDef | undefined {
  if (!name) return undefined
  const def = LANDMARKS.find((landmark) => landmark.match.test(name.trim()))
  if (!def) return undefined
  // Fit every model to its plot, whichever one it is, so this cannot be forgotten.
  return { ...def, build: (plot) => fitToPlot(def.build(plot), plot.radius) }
}

// ------------------------------------------------------------------ who gets the model

/**
 * Which footprint in the map actually carries each landmark model.
 *
 * A landmark's name is not always on the building the model is of. KICC is the case that
 * started this: the map gives the tower's own drum no name at all, puts "…Convention
 * Centre" on a crown stacked 102 m up, and puts "…Conference Centre" on a low wing beside
 * it. Matching by name alone therefore asked the bake to draw the tower's model twice — at
 * 102 m, where `buildBuildingMesh` refuses a landmark with a base (a model hanging in the
 * air needs its own plinth), and once across the street on a wing, which is why the skyline
 * had two extruded boxes where KICC should have been.
 *
 * So the whole zone is looked at once, before it is cut into chunks, and one grounded
 * footprint per landmark is chosen to carry the model: the tallest of the ways that either
 * carry the name themselves or stand under a named part. Every other way that shares the
 * name keeps its mapped footprint, which is what the landmark register has always said it
 * should do ("only the tower gets the model; the others keep their mapped footprints").
 */
export interface LandmarkHosts {
  /** Footprint way id → the name to look its model up under, for a way that lacks it. */
  alias: Map<number, string>
  /** Way ids that match a landmark name but are not the model's host: extrude them. */
  suppress: Set<number>
  /** Way id → the plot its model is built on, which is the site rather than the footprint. */
  plots: Map<number, Plot>
}

/** How far above a roof a stacked part may start and still be counted as standing on it. */
const ON_TOP_TOLERANCE = 20

function baseOf(b: { b?: number }): number {
  return b.b ?? 0
}

/** Centre and furthest corner of a footprint, in metres. */
function plotOf(ring: number[]): { x: number; z: number; radius: number } {
  const [x, z] = ringCentroid(ring)
  let radius = 0
  for (let i = 0; i < ring.length; i += 2) {
    radius = Math.max(radius, Math.hypot(ring[i] - x, ring[i + 1] - z))
  }
  return { x, z, radius }
}

/**
 * The ground-level footprints a stacked part stands on: its centroid is inside them, and it
 * begins about where their roof is. `lifts.ts` needs the same answer to find a shaft; this
 * copy is deliberately separate, because geometry must not import the lift planner.
 */
function hostsOf(part: ZoneBuilding, grounded: readonly ZoneBuilding[]): ZoneBuilding[] {
  const at = plotOf(part.p)
  return grounded.filter((host) => {
    const roof = host.h
    if (baseOf(part) < roof - ON_TOP_TOLERANCE) return false
    if (baseOf(part) > roof + ON_TOP_TOLERANCE) return false
    return pointInRing(at.x, at.z, host.p)
  })
}

/**
 * A mapped footprint whose building is not a prism in the chunk mesh, but a model mounted in the
 * world instead — so far, only KICC, whose foyer is somewhere you can walk into.
 *
 * `zone/zoneWorker.ts` drops these ways before it builds any geometry, because an extruded prism
 * would seal the custom model's entrance behind a wall you can neither see nor shoot. It is a name
 * test because that is all the zone gives us; `suppress` above answers the opposite question
 * (footprints that match a landmark and are *not* the host, which are extruded as boxes).
 *
 * Note which way this does NOT cover: a landmark whose model is built by `buildBuildingMesh` —
 * KICC's tower drum, Parliament's clock — is drawn into the chunk mesh and so collides with the
 * rest of the city, footprint and all. Only pieces that start above the ground are absent from
 * `physics/buildingWalls.ts`, and the zone index already skips those.
 */
export function ridesInWorld(building: ZoneBuilding): boolean {
  return building.n?.includes('Kenyatta International Convention Centre') ?? false
}

export function resolveLandmarkHosts(buildings: readonly ZoneBuilding[], q: number): LandmarkHosts {
  const toMetres = (ring: number[]) => ring.map((value) => value / q)
  const grounded = buildings.filter((b) => baseOf(b) < 0.5)
  const alias = new Map<number, string>()
  const suppress = new Set<number>()
  const plots = new Map<number, Plot>()

  for (const def of LANDMARKS) {
    const named = buildings.filter((b) => def.match.test((b.n ?? '').trim()))
    if (named.length === 0) continue
    // Ways that carry the model's name but start in the air, and the footprints under them.
    const stacked = named.filter((b) => baseOf(b) >= 0.5)
    const hosted = stacked.flatMap((part) => hostsOf(part, grounded))
    const candidates = [...named.filter((b) => baseOf(b) < 0.5), ...hosted]
    if (candidates.length === 0) continue

    // The tallest of them is the tower: the map's low wing beside it is not the landmark.
    const host = candidates.reduce((tallest, b) => (b.h > tallest.h ? b : tallest))
    const ring = toMetres(host.p)
    const at = plotOf(ring)
    // A site whose name also sits on a stacked part is taller than any single way of it:
    // the crown above the KICC drum is part of the tower, so the model is drawn to the
    // height of the whole site rather than to the height of the footprint it sits on.
    const height = Math.max(host.h, ...stacked.map((b) => b.h))
    // The width, deliberately, is not: the model stays inside the footprint that carries it,
    // so the plinth never grows over the wing next door and swallows its collision.
    plots.set(host.id, { x: at.x, z: at.z, radius: at.radius, height, ring })
    // A drum with no name of its own borrows the name of the part stacked on it, which is
    // how the tower is found at all.
    const borrowed = stacked.find((b) => b.n)?.n
    if (host.n === undefined && borrowed) alias.set(host.id, borrowed)
    for (const b of named) if (b.id !== host.id) suppress.add(b.id)
    for (const b of hosted) if (b.id !== host.id) suppress.add(b.id)
  }

  return { alias, suppress, plots }
}
