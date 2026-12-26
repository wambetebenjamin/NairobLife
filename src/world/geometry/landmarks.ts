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
  const trim = hex('#d8c8a8')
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
  const white = hex('#ddd6c8')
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
 * The Kenya National Archives: a low colonial block on the wedge between Moi Avenue and
 * Tom Mboya Street, and the city's best-known meeting point.
 *
 * The generic extrusion gave the capture angle a blank wall, because OSM records only the
 * outline and a 7.6 m height. The verified front reference (Jorge Láscar, CC BY 2.0) shows
 * the actual character: a symmetrical two-storey facade, a deep columned portico with an
 * entablature across the middle bays, a row of upper windows above the cornice, quoined
 * corners, and a flat parapet roof with a flagpole. Those features are modelled; the sign
 * lettering is not, so no real text or logo is reproduced.
 *
 * The portico faces the long street elevation, and the arcade faces the pavement the game
 * teleports the player onto (Moi Avenue/Tom Mboya side). Both stay inside the mapped
 * footprint: nothing here moves the building or changes its outline.
 */
export function archives(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  // The long elevation runs along the plot's local x. Leave a metre of shoulder so the
  // quoins, portico and steps cannot push the model through a neighbouring footprint.
  const U = f.halfU * 0.9
  const V = f.halfV * 0.8
  const wall = hex('#d8cfba')
  const stone = hex('#eee5d1')
  const shade = hex('#b3a88f')
  const dark = hex('#3f3a30')
  const roof = hex('#8a836f')
  const seed = 0.5
  // OSM's 7.6 m is a plausible ground-floor height, but the building clearly reads as two
  // storeys in the reference. Keep the mapped height as a floor, not a limit.
  const ground = Math.max(4.2, plot.height * 0.56)
  const upper = ground + Math.max(3.2, plot.height * 0.42)
  const cornice = upper + 0.75

  // Main block, plinth, and a deep parapet roof.
  b.box([0, (cornice + 0.2) / 2, 0], [U * 2, cornice - 0.2, V * 2], wall, 1, seed)
  b.box([0, 0.25, 0], [U * 2.08, 0.5, V * 2.08], stone, 0, seed)
  b.box([0, cornice, 0], [U * 2.1, 0.7, V * 2.1], stone, 0, seed)
  b.box([0, cornice + 0.45, 0], [U * 1.88, 0.9, V * 1.88], roof, 0, seed)
  // A string course between the two storeys — the horizontal line the photographs show.
  b.box([0, ground, 0], [U * 2.04, 0.45, V * 2.04], shade, 0, seed)

  // Quoin strips at the corners, then the arcade that gives this building its face.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box([sx * U, (cornice + 0.4) / 2, sz * V], [1.05, cornice - 0.4, 1.05], stone, 0, seed)
    }
  }
  const bays = 9
  const bay = (U * 2) / bays
  const front = V + 0.2
  for (let i = 0; i < bays; i++) {
    const x = -U + bay * (i + 0.5)
    // A deep reveal behind each opening makes the arcade read as arches from the street.
    b.box([x, ground * 0.48, front - 0.62], [bay * 0.66, ground * 0.74, 0.24], dark, 0, seed)
    if (i < bays - 1) {
      b.box([x + bay / 2, (ground + 0.6) / 2, front], [bay * 0.28, ground + 0.6, 0.62], stone, 0, seed)
    }
    // Upper windows, one per bay, set just proud of the wall so they cast a shadow line.
    b.box([x, (ground + upper) / 2 + 0.25, front - 0.14], [bay * 0.44, (upper - ground) * 0.46, 0.3], dark, 0, seed)
  }
  b.box([0, ground + 0.35, front], [U * 2, 0.62, 0.82], stone, 0, seed)
  b.box([0, upper + 0.22, front], [U * 2.06, 0.72, 1.02], stone, 0, seed)

  // Portico across the middle five bays: six columns, an entablature, and a shallow pediment.
  const portico = bay * 5
  const porticoFront = front + 1.55
  b.box([0, cornice + 1.25, porticoFront - 0.35], [portico * 0.98, 1.15, 2.3], stone, 0, seed)
  b.box([0, cornice + 2.3, porticoFront - 0.35], [portico * 0.86, 0.8, 1.7], shade, 0, seed)
  b.box([0, cornice + 3.05, porticoFront - 0.35], [portico * 0.7, 0.75, 1.1], stone, 0, seed)
  for (let i = 0; i < 6; i++) {
    const x = -portico / 2 + (portico * (i + 0.5)) / 6
    b.lathe(
      x,
      porticoFront,
      [
        [0.72, ground - 0.15],
        [0.56, ground],
        [0.48, cornice - 0.05],
        [0.6, cornice - 0.05],
        [0.6, cornice + 0.45],
      ],
      stone,
      { segments: 12, facade: 0, seed },
    )
  }
  // Entrance steps down to the pavement, with a dark doorway under the centre bays.
  b.box([0, ground * 0.36, porticoFront + 0.05], [bay * 1.7, ground * 0.72, 0.55], dark, 0, seed)
  for (let i = 0; i < 3; i++) {
    b.box(
      [0, 0.17 + i * 0.16, porticoFront + 0.72 - i * 0.34],
      [bay * 2.15 - i * 0.5, 0.34, 0.34],
      stone,
      0,
      seed,
    )
  }

  // The side elevation is the shorter one; give it plain bays so the block reads as a
  // building from Tom Mboya Street too, not a long blank wall.
  const sideBays = 5
  for (let i = 0; i < sideBays; i++) {
    const z = -V + (V * 2 * (i + 0.5)) / sideBays
    b.box([-U - 0.16, (ground + upper) / 2 + 0.1, z], [0.3, (upper - ground) * 0.52, bay * 0.36], dark, 0, seed)
    b.box([U + 0.16, (ground + upper) / 2 + 0.1, z], [0.3, (upper - ground) * 0.52, bay * 0.36], dark, 0, seed)
  }
  for (let i = 0; i < sideBays; i++) {
    const z = -V + (V * 2 * (i + 0.5)) / sideBays
    b.box([-U - 0.18, ground * 0.45, z], [0.36, ground * 0.66, bay * 0.55], dark, 0, seed)
  }

  // Flagpole and rooftop plant from the verified front view.
  b.box([0, cornice + 2.7, -V * 0.15], [0.18, 4.4, 0.18], shade, 0, seed)
  b.box([U * 0.55, cornice + 0.85, -V * 0.25], [2.4, 1.0, 1.8], shade, 0, seed)
  b.box([-U * 0.58, cornice + 0.75, V * 0.15], [1.7, 0.8, 1.5], shade, 0, seed)

  return orient(b.finish(), f)
}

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
    | { area: number; yaw: number; halfU: number; halfV: number; ux: number; uz: number; cu: number; cv: number }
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
  const cx = best.cu * best.ux + best.cv * -best.uz
  const cz = best.cu * best.uz + best.cv * best.ux
  return { yaw: best.yaw, halfU: best.halfU, halfV: best.halfV, ox: cx - plot.x, oz: cz - plot.z }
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
 * Kencom House: the long cream slab where Kenyatta Avenue, Moi Avenue and Moktar Dendy
 * meet, and the busiest bus stage in town.
 *
 * Its shape is nothing like the extruded box the generic rules give it. Read from the
 * front reference (DesiBoy101, CC BY 4.0, docs/environment/reference/sheets/kencom-house):
 * a low podium, a slab of horizontal banding, and two taller end towers with rounded
 * shoulders, small square windows and a thicket of rooftop aerials. The palette is the
 * sheet's own (#C8B78D walls, #A08A62 shadow, #383D3A openings).
 */
export function kencom(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  const U = f.halfU * 0.86
  const V = f.halfV * 0.8
  const H = Math.max(28, plot.height)
  const wall = hex('#cbb98f')
  const shade = hex('#a08a62')
  const trim = hex('#ded0ae')
  const dark = hex('#383d3a')
  const seed = 0.22

  // The podium: a wide, low base with the stage and shops under it.
  b.box([0, 2.4, 0], [U * 2, 4.8, V * 2], trim, 1, seed)
  for (const side of [1, -1]) {
    b.box([0, 1.9, side * (V + 0.15)], [U * 1.86, 2.6, 0.4], dark, 0, seed)
  }
  b.box([0, 4.9, 0], [U * 2.04, 0.5, V * 2.04], shade, 0, seed)

  // The slab: nine floors of ribbon glazing between concrete bands.
  const slabBase = 5.1
  const slabTop = H - 4.2
  b.box([0, (slabBase + slabTop) / 2, 0], [U * 1.7, slabTop - slabBase, V * 1.5], wall, 2, seed)
  const floors = Math.max(4, Math.round((slabTop - slabBase) / 3.4))
  for (let i = 0; i <= floors; i++) {
    const y = slabBase + ((slabTop - slabBase) * i) / floors
    for (const side of [1, -1]) {
      b.box([0, y, side * V * 0.78], [U * 1.74, 0.55, 0.5], trim, 0, seed)
    }
  }
  // Vertical piers break the banding, which is what the sculpted frame reads as.
  const piers = Math.max(4, Math.round((U * 1.7) / 6))
  for (let i = 0; i <= piers; i++) {
    const x = -U * 0.85 + (U * 1.7 * i) / piers
    for (const side of [1, -1]) {
      b.box([x, (slabBase + slabTop) / 2, side * V * 0.8], [0.9, slabTop - slabBase, 0.7], trim, 0, seed)
    }
  }

  // The two end towers, taller than the slab, with shouldered tops.
  for (const side of [1, -1]) {
    const x = side * (U * 0.84)
    const top = H + 2.6
    b.box([x, top / 2, 0], [U * 0.3, top, V * 1.12], wall, 1, seed)
    b.box([x, top + 0.7, 0], [U * 0.34, 1.4, V * 1.2], trim, 0, seed)
    // A stack of small windows on the outward face, not a curtain of glass.
    for (let i = 0; i < 8; i++) {
      const y = 6 + i * 3.6
      if (y > top - 3) break
      b.box([x + side * U * 0.16, y, 0], [0.35, 1.6, V * 0.5], dark, 0, seed)
    }
    // Rooftop aerials: the thing that makes Kencom recognisable against the sky.
    for (let i = 0; i < 3; i++) {
      const z = (i - 1) * V * 0.35
      b.box([x, top + 4.4, z], [0.16, 6, 0.16], dark, 0, seed)
    }
  }

  // Plant on the slab roof, and a deep eave.
  b.box([0, slabTop + 0.9, -V * 0.2], [U * 1.1, 1.8, V * 0.5], shade, 0, seed)
  b.box([-U * 0.3, slabTop + 1.4, V * 0.25], [U * 0.3, 2.8, V * 0.35], trim, 0, seed)

  return orient(b.finish(), f)
}

/**
 * The Hilton: a round tower on a low podium, next to the Kencom stage.
 *
 * OSM has this outline at 14.4 m, which is the height of the old wing rather than of the
 * tower; the hotel's own material and every street view describe a 17-storey drum, so the
 * model is built at ~62 m from the tower reference and the mapped outline is left alone.
 * What the sheet asks for and the extrusion never delivers: a circular plan, continuous
 * horizontal bands, a flat crowned roof with plant on it.
 */
export function hilton(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  const U = f.halfU * 0.82
  const V = f.halfV * 0.82
  // 17 floors of ~3.4 m over a 10 m podium, from the reference sheet's own estimate.
  const H = Math.max(52, Math.min(66, plot.height > 30 ? plot.height : 62))
  const wall = hex('#d3c6a8')
  const shade = hex('#9a8c72')
  const dark = hex('#34434a')
  const trim = hex('#c2bca8')
  const seed = 0.44
  const drum = Math.min(U, V) * 0.72

  // The podium and the old low wing along one side.
  b.box([0, 5, 0], [U * 2, 10, V * 2], wall, 1, seed)
  b.box([0, 10.3, 0], [U * 2.06, 0.6, V * 2.06], trim, 0, seed)
  for (const side of [1, -1]) {
    b.box([0, 3.6, side * (V + 0.2)], [U * 1.7, 3.4, 0.5], dark, 0, seed)
  }

  // The tower: one continuous drum, banded.
  b.lathe(
    0,
    0,
    [
      [drum, 10],
      [drum * 1.01, H * 0.6],
      [drum, H],
    ],
    shade,
    { segments: 30, facade: 2, seed },
  )
  // Balcony bands: a shallow ring every second floor, which is the tower's real rhythm.
  const rings = Math.max(6, Math.round((H - 12) / 6.8))
  for (let i = 1; i <= rings; i++) {
    const y = 12 + ((H - 14) * i) / rings
    b.lathe(0, 0, [[drum * 1.05, y], [drum * 1.05, y + 0.45]], trim, { segments: 28, facade: 0, seed })
  }

  // The crown: a parapet ring, roof slab, plant and a flagpole.
  b.disc(0, H, 0, drum * 1.02, trim, 30)
  b.lathe(
    0,
    0,
    [
      [drum * 1.04, H],
      [drum * 1.04, H + 1.5],
      [drum * 0.98, H + 1.5],
    ],
    wall,
    { segments: 30, facade: 0, seed },
  )
  b.box([drum * 0.3, H + 2.6, -drum * 0.2], [4, 2.2, 3], shade, 0, seed)
  b.box([-drum * 0.35, H + 2.2, drum * 0.3], [3, 1.4, 2.4], shade, 0, seed)
  b.box([0, H + 5.5, 0], [0.24, 8, 0.24], dark, 0, seed)

  return orient(b.finish(), f)
}

/**
 * Teleposta Towers: the yellow-framed tower on Kenyatta Avenue by the GPO.
 *
 * From the front reference (Rotsee2, CC BY-SA 3.0): pale concrete piers the full height of
 * the tower with dark blue glass between them, a crown that steps in twice, and a lattice
 * telecommunications mast above it — the mast is the part the skyline is missing.
 */
export function teleposta(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  const U = f.halfU * 0.94
  const V = f.halfV * 0.94
  const H = Math.max(60, plot.height)
  const wall = hex('#cdc6ae')
  const trim = hex('#e7c26c')
  const glass = hex('#5f7780')
  const dark = hex('#344a53')
  const seed = 0.66

  // Street block, then the tower above it.
  b.box([0, 6, 0], [U * 2, 12, V * 2], wall, 1, seed)
  b.box([0, 12.4, 0], [U * 2.08, 0.8, V * 2.08], trim, 0, seed)
  b.box([0, 13 + (H - 13) / 2, 0], [U * 1.7, H - 13, V * 1.5], glass, 4, seed)

  // Piers up the long faces, in the tower's own yellow frame.
  const rows = Math.max(3, Math.round((U * 1.7) / 5))
  for (let i = 0; i <= rows; i++) {
    const x = -U * 0.85 + (U * 1.7 * i) / rows
    for (const side of [1, -1]) {
      b.box([x, 13 + (H - 13) / 2, side * V * 0.78], [0.85, H - 13, 0.7], trim, 0, seed)
    }
  }
  for (const side of [1, -1]) {
    b.box([side * U * 0.88, 13 + (H - 13) / 2, 0], [0.7, H - 13, V * 1.5], trim, 0, seed)
  }

  // A crown that steps in twice, then the mast.
  b.box([0, H + 1.4, 0], [U * 1.78, 2.8, V * 1.58], wall, 0, seed)
  b.box([0, H + 4.2, 0], [U * 1.1, 2.8, V * 1.0], wall, 0, seed)
  b.box([0, H + 6.4, 0], [U * 0.7, 1.6, V * 0.6], trim, 0, seed)
  const mast = H + 26
  for (const [ax, az] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    b.box([ax * 1.1, H + 7.2 + (mast - H - 7.2) / 2, az * 1.1], [0.28, mast - H - 7.2, 0.28], dark, 0, seed)
  }
  for (let i = 0; i < 6; i++) {
    const y = H + 8 + i * 2.9
    b.box([0, y, 0], [2.4, 0.22, 2.4], dark, 0, seed)
    b.box([0, y, 0], [1.6, 0.22, 1.6], dark, 0, seed)
  }
  b.box([0, mast + 1.6, 0], [0.2, 3.2, 0.2], dark, 0, seed)

  return orient(b.finish(), f)
}

/**
 * The ICEA Building: a grey concrete grid on Kenyatta Avenue, capped where the mast of
 * Times Tower rises behind it.
 *
 * The sheet's own summary is "concrete frame, blue-grey glazing, rectangular grid" — which
 * is a punched facade on a pale frame, not the curtain wall the generic rule picks for a
 * 59 m tower. It is modelled as a tower on a wider base, with a service storey on top.
 */
export function icea(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  const U = f.halfU * 0.92
  const V = f.halfV * 0.92
  const H = Math.max(40, plot.height)
  const frame = hex('#a7aaa3')
  const glass = hex('#627f8b')
  const dark = hex('#343f43')
  const trim = hex('#c8bfa8')
  const seed = 0.77

  b.box([0, 5.5, 0], [U * 2, 11, V * 2], frame, 1, seed)
  for (const side of [1, -1]) {
    b.box([0, 3.2, side * (V + 0.15)], [U * 1.7, 3.2, 0.4], dark, 0, seed)
  }
  b.box([0, 11.4, 0], [U * 2.06, 0.8, V * 2.06], trim, 0, seed)

  // The tower: a grid of punched windows, with the frame left bare at the corners.
  b.box([0, 12 + (H - 12) / 2, 0], [U * 1.6, H - 12, V * 1.6], glass, 1, seed)
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      b.box([sx * U * 0.8, 12 + (H - 12) / 2, sz * V * 0.8], [1.3, H - 12, 1.3], frame, 0, seed)
    }
  }
  // A horizontal band every four floors, so the grid reads as concrete and glass.
  const bands = Math.max(3, Math.round((H - 12) / 14))
  for (let i = 1; i <= bands; i++) {
    const y = 12 + ((H - 12) * i) / (bands + 1)
    b.box([0, y, 0], [U * 1.66, 0.55, V * 1.66], frame, 0, seed)
  }
  b.box([0, H + 0.9, 0], [U * 1.68, 1.8, V * 1.68], frame, 0, seed)
  b.box([U * 0.2, H + 3.4, -V * 0.1], [U * 0.5, 3.2, V * 0.45], trim, 0, seed)

  return orient(b.finish(), f)
}

/**
 * Anniversary Towers: three glass slabs of different heights on one podium, corner of
 * Kenyatta Avenue and Haile Selassie.
 *
 * From the reference (Rotsee2, CC BY-SA 3.0): blue-green grid glazing, pale concrete piers
 * running the full height with shouldered caps, and an arched link at street level between
 * the slabs. Three slabs rather than one box is what makes it read as this building.
 */
export function anniversaryTowers(plot: Plot): LandmarkMesh {
  const b = new Lathe()
  const f = frameOf(plot)
  const U = f.halfU * 0.94
  const V = f.halfV * 0.94
  const H = Math.max(50, plot.height)
  const glass = hex('#7f9ea8')
  const frame = hex('#c6c1b2')
  const dark = hex('#2f3d44')
  const trim = hex('#ded9c9')
  const seed = 0.88

  // Podium, with the arched link between the towers left as a recess.
  b.box([0, 4.5, 0], [U * 2, 9, V * 2], frame, 1, seed)
  b.box([0, 2.4, V * 0.6], [U * 0.5, 4.8, V * 0.9], dark, 0, seed)
  b.box([0, 9.4, 0], [U * 2.06, 0.8, V * 2.06], trim, 0, seed)

  // Three slabs, tallest in the middle, each with its own pier rhythm.
  const slabs: [number, number, number, number][] = [
    [-U * 0.62, H, U * 0.62, V * 1.3],
    [U * 0.06, H * 0.78, U * 0.44, V * 1.4],
    [U * 0.68, H * 0.92, U * 0.5, V * 1.2],
  ]
  for (const [cx, top, halfWidth, halfDepth] of slabs) {
    b.box([cx, 9.8 + (top - 9.8) / 2, 0], [halfWidth * 2, top - 9.8, halfDepth], glass, 1, seed)
    const piers = Math.max(2, Math.round((halfWidth * 2) / 4.4))
    for (let i = 0; i <= piers; i++) {
      const x = cx - halfWidth + (halfWidth * 2 * i) / piers
      for (const side of [1, -1]) {
        b.box([x, 9.8 + (top - 9.8) / 2, side * halfDepth * 0.52], [0.7, top - 9.8, 0.5], frame, 0, seed)
      }
    }
    // Shouldered caps: each pier finishes with a short solid block above the glazing.
    for (let i = 0; i <= piers; i++) {
      const x = cx - halfWidth + (halfWidth * 2 * i) / piers
      b.box([x, top + 0.9, 0], [1.2, 1.8, halfDepth * 1.08], frame, 0, seed)
    }
    b.box([cx, top + 2.1, 0], [halfWidth * 2.1, 0.6, halfDepth * 1.1], trim, 0, seed)
  }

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
  { kind: 'kicc', match: /^kenyatta international convention centre$/i, build: kicc },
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
