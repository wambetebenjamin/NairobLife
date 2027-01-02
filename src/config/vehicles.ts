/**
 * The vehicles: what each one is, how big it is and how it drives.
 *
 * Handling is tuned here, not in the simulation. Every number is in metres, seconds and
 * radians unless it says otherwise, and each one means something you can feel from the
 * driver's seat; `src/vehicles/sim/vehicleSim.ts` explains how they are used.
 *
 * No DOM or three.js imports: the tests and (later) a server can read this file.
 */

export type VehicleKind = 'car' | 'boda' | 'superbike' | 'matatu' | 'nganya'

export const VEHICLE_KINDS: readonly VehicleKind[] = [
  'car',
  'boda',
  'superbike',
  'matatu',
  'nganya',
]

export interface VehicleSpec {
  kind: VehicleKind

  // ---- size
  length: number
  width: number
  /** Roof height above the ground. */
  height: number
  /** Distance between the front and rear axles. */
  wheelbase: number
  /** Distance between the left and right wheels. Zero for two-wheelers. */
  track: number
  wheelRadius: number
  wheelWidth: number
  /** How much heavier than a boda, roughly. Decides who moves when two vehicles touch. */
  mass: number

  // ---- engine and brakes
  /** Flat out, in m/s. The pull of the engine fades to nothing as speed approaches it. */
  topSpeed: number
  reverseSpeed: number
  /** Acceleration from a standstill, in m/s². */
  accel: number
  /** Braking, in m/s². */
  brake: number
  /** Slowing with your foot off everything, in m/s²: a constant part, and a part per m/s of speed. */
  rolling: number
  drag: number

  // ---- steering and grip
  /** Sideways acceleration the tyres can hold before the vehicle slides, in m/s². */
  grip: number
  /** The same with the handbrake on: low, so the tail steps out. */
  handbrakeGrip: number
  /** Steering angle of the front wheels at parking speed. */
  steerLock: number
  /**
   * Sideways acceleration that full steering asks for at speed, in m/s². Keeping it under
   * `grip` means the vehicle goes where it is pointed; above it, full lock makes it slide.
   */
  steerG: number
  /** How quickly the steering wheel follows the key or stick, in full-locks per second. */
  steerRate: number
  /** How quickly the vehicle starts to turn once the wheels are turned, per second. */
  yawResponse: number

  // ---- how the body moves on its springs (looks only)
  /** Body roll in a corner, in radians per m/s² of sideways acceleration. Negative leans in. */
  roll: number
  /** Nose dive under braking and squat under power, in radians per m/s². */
  dive: number

  // ---- collision shape: circles along the centre line
  /** How far ahead of the centre each circle sits; negative is behind. */
  circles: readonly number[]
  circleRadius: number

  // ---- camera and seat
  camera: { distance: number; height: number }
  /**
   * Where the first-person camera sits: right, up, forward of the centre. On an open seat
   * it is the rider's head. A closed vehicle has no interior to look out of, so it is a
   * bonnet camera: on the centre line, just in front of the windscreen.
   */
  eye: readonly [number, number, number]
  /** The driver sits in the open — exposed to weather, and helmeted — rather than in a cabin. */
  openSeat: boolean
  /** Where the driver's body goes, and what it holds on to. See `RiderRig`. */
  rider: RiderRig
  /** Where the driver steps out: metres to the right of the centre line. Kenya drives on the left, so the wheel is on the right. */
  door: number
}

/**
 * The driver's seat, in vehicle-local metres: right of the centre line, up off the ground, forward
 * of the vehicle's centre — the same frame as `eye` above, and for the same reason.
 *
 * These are the points rider IK solves against (see `src/player/riderIK.ts`): the body is placed at
 * `hips`, then the arms and legs are aimed at `hands` and `feet`. A fixed pose table cannot do that,
 * because a figure's limbs are however long the figure's rig says they are and a bike's bars are
 * wherever its model puts them; the two only met by accident, and a rider whose hands hang in the air
 * beside the bars is what that accident looked like.
 *
 * `spread` is half the distance between the two grips, or between a hand and the wheel's rim; `splay`
 * is how far the knees come apart to clear a tank or a transmission.
 */
export interface RiderRig {
  hips: readonly [number, number, number]
  hands: readonly [number, number, number]
  feet: readonly [number, number, number]
  spread: number
  splay: number
}

const deg = (degrees: number) => (degrees * Math.PI) / 180

export const VEHICLES: Record<VehicleKind, VehicleSpec> = {
  /** The everyday car you drive and park about the city. Quick, light on its feet. */
  car: {
    kind: 'car',
    // Dimensions are metres. `height` is the roof, and it is load-bearing: the collision box
    // ends there, so it is the surface the player, a jumping pedestrian or a dropped crate
    // lands on. The models wear it via view/modelFit.ts, which stretches a model drawn lower
    // up to this line and leaves one drawn taller alone -- so this is the height of the cars
    // you climb onto, the low saloons and hypercars of the menu, not of the tallest SUV in
    // the traffic (those simply draw above the box; scripts/vehicle-roofs.mjs audits them).
    length: 4.85,
    width: 1.93,
    height: 1.3,
    wheelbase: 2.85,
    track: 1.6,
    wheelRadius: 0.36,
    wheelWidth: 0.21,
    mass: 8,
    topSpeed: 29,
    reverseSpeed: 9,
    accel: 6.0,
    brake: 20,
    rolling: 1.1,
    drag: 0.045,
    grip: 19,
    handbrakeGrip: 4.2,
    steerLock: deg(35),
    steerG: 11.5,
    steerRate: 4.0,
    yawResponse: 10,
    roll: 0.0085,
    dive: 0.006,
    circles: [-1.5, 0, 1.5],
    circleRadius: 0.94,
    camera: { distance: 7.4, height: 1.75 },
    eye: [0, 1.1, 1.1],
    openSeat: false,
    // A saloon: the driver is on the right (Kenya drives on the left), hips just behind the centre
    // line, hands on the near side of the rim rather than at the hub, feet in the footwell.
    rider: {
      hips: [0.34, 0.58, -0.16],
      hands: [0.34, 0.92, 0.21],
      feet: [0.34, 0.18, 0.42],
      spread: 0.14,
      splay: 0.1,
    },
    door: 1.55,
  },

  /** A 150 cc motorbike taxi. Fastest off the line, leans into corners, fits anywhere. */
  boda: {
    kind: 'boda',
    length: 2.02,
    width: 0.76,
    height: 1.14,
    wheelbase: 1.32,
    track: 0,
    wheelRadius: 0.3,
    wheelWidth: 0.1,
    mass: 1,
    topSpeed: 23,
    reverseSpeed: 1.6,
    accel: 7.5,
    brake: 16,
    rolling: 1.3,
    drag: 0.05,
    grip: 16,
    handbrakeGrip: 4.6,
    steerLock: deg(31),
    steerG: 9.4,
    steerRate: 4.2,
    yawResponse: 12,
    // A bike leans the other way from a car: into the corner, by as much as balance needs.
    roll: -0.085,
    dive: 0.004,
    circles: [-0.52, 0.52],
    circleRadius: 0.44,
    camera: { distance: 5.6, height: 1.6 },
    eye: [0, 1.56, -0.02],
    openSeat: true,
    // A boda: the same saddle the old two-number `seat` described, with bars the hands can reach
    // ahead of the shoulders and pegs below and slightly behind the hips.
    rider: {
      hips: [0, 0.8, -0.22],
      hands: [0, 1.04, 0.28],
      feet: [0, 0.36, -0.06],
      spread: 0.15,
      splay: 0.2,
    },
    door: 0.95,
  },

  /**
   * A litre-class sportbike: the fastest thing in the game, and the least forgiving.
   *
   * It is *not* a faster boda. A nduthi is a 150 cc commuter — soft, slow, built to carry a
   * passenger and a sack of onions. The superbike is a different machine with different rules: it
   * pulls harder, steers quicker, leans further and stops shorter, and it asks for all of that back
   * the moment the rider asks for something the tyres cannot hold. The numbers below are the shape
   * of that argument:
   *
   *  - `topSpeed` 42 m/s (~150 km/h) is a long way under a real liter bike's ~290 km/h, and that is
   *    deliberate: the CBD's streets are mapped at their real width, and the fastest speed a player
   *    can hold through a junction is what a vehicle actually is. Anything quicker is a cut-scene.
   *  - `grip` 21 m/s² is the best in the game — sport tyres are the reason a bike beats a car into
   *    a corner, and the number has to be higher than `car` for that to be true in the sim.
   *  - `roll` is *less* per m/s² than the boda's, but `steerG` is higher, so at full lock the bike
   *    still ends up leaning further (~50° against the boda's ~45°). Knee-down, and only just.
   *  - `mass` sits just above the boda's, so it can be shoved by a matatu but brushes past a parked
   *    car. Two wheels, so `track` is 0 and the collision shape is the same two circles.
   */
  superbike: {
    kind: 'superbike',
    length: 2.14,
    width: 0.76,
    // The bar height of the bike, which is the surface a player lands on: seat 0.84, and the screen
    // and mirrors draw a little above it the same way the uploaded bodas do.
    height: 1.26,
    wheelbase: 1.46,
    track: 0,
    wheelRadius: 0.33,
    wheelWidth: 0.13,
    mass: 1.6,
    topSpeed: 42,
    reverseSpeed: 1.2,
    accel: 9.5,
    brake: 22,
    rolling: 1.2,
    drag: 0.055,
    grip: 21,
    handbrakeGrip: 5.2,
    steerLock: deg(38),
    steerG: 12.6,
    steerRate: 4.6,
    yawResponse: 13,
    roll: -0.072,
    dive: 0.007,
    circles: [-0.55, 0.55],
    circleRadius: 0.42,
    camera: { distance: 5.9, height: 1.72 },
    eye: [0, 1.62, 0.06],
    openSeat: true,
    // Folded forward over the tank rather than sat up on a boda: a high, rearward saddle, the bars
    // barely above it, and pegs up and forward so the knees come inside the tank. The `splay` is what
    // puts the inside knee out at a corner. The saddle-to-grip line is kept no longer than the boda's,
    // because a real clip-on is further out and the 1.45 m figure in `player/riderIK.test.ts` would
    // have to hang off the bars to prove it — the posture is carried by the low bar *height* instead.
    rider: {
      hips: [0, 0.84, -0.28],
      hands: [0, 1.02, 0.17],
      feet: [0, 0.55, 0],
      spread: 0.17,
      splay: 0.22,
    },
    door: 0.95,
  },

  /** A full-size Isuzu ELF / 14-seater matatu. Tall and heavy, with truck-scale bodywork. */
  matatu: {
    kind: 'matatu',
    length: 6.1,
    width: 2.25,
    height: 2.8,
    wheelbase: 3.5,
    track: 1.82,
    wheelRadius: 0.42,
    wheelWidth: 0.26,
    mass: 22,
    topSpeed: 22,
    reverseSpeed: 6,
    accel: 4.0,
    brake: 15,
    rolling: 1.1,
    drag: 0.045,
    grip: 16,
    handbrakeGrip: 3.5,
    steerLock: deg(34),
    steerG: 8.8,
    steerRate: 4.0,
    yawResponse: 7.8,
    roll: 0.012,
    dive: 0.008,
    circles: [-2.0, -0.67, 0.67, 2.0],
    circleRadius: 1.05,
    camera: { distance: 10.3, height: 2.8 },
    eye: [0, 1.95, 2.8],
    openSeat: false,
    // A 14-seater: up on the cab floor beside the entry, knees forward rather than under the hips.
    rider: {
      hips: [0.45, 1.28, 1.35],
      hands: [0.45, 1.62, 1.85],
      feet: [0.45, 0.78, 1.78],
      spread: 0.18,
      splay: 0.14,
    },
    door: 1.65,
  },

  /**
   * A nganya: the 33-seater minibus Nairobi turns into rolling art, with a wing on the
   * roof, a row of spotlights and lights down the skirts. Twice the weight of the
   * 14-seater and the longest thing here; it needs the whole road to turn round.
   */
  nganya: {
    kind: 'nganya',
    length: 7.2,
    width: 2.3,
    height: 2.95,
    wheelbase: 3.9,
    track: 1.92,
    wheelRadius: 0.42,
    wheelWidth: 0.3,
    mass: 30,
    topSpeed: 22,
    reverseSpeed: 6,
    accel: 4.0,
    brake: 15,
    rolling: 1.0,
    drag: 0.04,
    grip: 16,
    handbrakeGrip: 3.6,
    steerLock: deg(38),
    steerG: 8.5,
    steerRate: 3.8,
    yawResponse: 7.8,
    roll: 0.016,
    dive: 0.009,
    circles: [-2.45, -1.225, 0, 1.225, 2.45],
    circleRadius: 1.15,
    camera: { distance: 12.6, height: 3.4 },
    eye: [0, 2.2, 3.5],
    openSeat: false,
    // A nganya: the driver's seat is a step above the front axle, and the wheel is a bus wheel.
    rider: {
      hips: [0.5, 1.46, 1.55],
      hands: [0.5, 1.84, 2.06],
      feet: [0.5, 0.99, 1.99],
      spread: 0.18,
      splay: 0.14,
    },
    door: 1.9,
  },
}

/**
 * Whether the player gets *on* this vehicle rather than into it: an open saddle, no doors, a helmet,
 * and the wording in the HUD and on the phone follows from it. `openSeat` is the physical fact and
 * this is the same fact read by the copy, so a third two-wheeler cannot be described as a cabin.
 */
export function isRidden(kind: VehicleKind): boolean {
  return VEHICLES[kind].openSeat
}

/** Shared driving rules that do not vary by vehicle. */
export const DRIVING = {
  /** Reach, in metres from the vehicle's bodywork, within which F gets you in. */
  reach: 2.4,
  /** You can only get out below this speed, in m/s (about 15 km/h). */
  exitSpeed: 4.2,
  /** Seconds after the last mouse movement before the camera swings back behind the vehicle. */
  cameraRecentre: 1.6,
  /** How firmly the camera follows the vehicle round a corner, per second. */
  cameraFollow: 3.4,
  /**
   * The share of the engine a wreck still loses: 0.6 means a car at full damage keeps 40% of its
   * pull. Braking is deliberately untouched — a vehicle that cannot stop is not a damaged vehicle,
   * it is an unplayable one. `ui/dashboard.ts` prints the same number the sim applies.
   */
  damagePull: 0.6,
  /** Extra field of view at top speed, in degrees. */
  speedFovKick: 12,
} as const

export type RGB = readonly [number, number, number]

/**
 * Paint, as sRGB hex. Nairobi's roads are mostly white, silver and grey imports, with the
 * odd bright one; the list is weighted the same way by repeating entries.
 */
export const CAR_PAINT: readonly string[] = [
  '#f1eee4',
  '#f1eee4',
  '#d4d9dc',
  '#a8b4bc',
  '#65717b',
  '#202b35',
  '#294c70',
  '#b84a32',
  '#e2a83b',
  '#557b54',
  '#287d83',
  '#734c77',
  '#c7aa7a',
  '#f0f0eb',
]

/** Working matatus: mostly white, some bright. The yellow band along the side is the law. */
export const MATATU_PAINT: readonly string[] = [
  '#f1f1ec',
  '#f1f1ec',
  '#7b1e22',
  '#16181c',
  '#1f4e9c',
  '#e2571e',
  '#3c8f3a',
  '#6b2c8f',
]

export const MATATU_BAND = '#f2c211'

/**
 * Sportbike paint. Fairings are bright and deliberately loud — the owners wash them more often
 * than they wash a car — and the black ones are the majority on any Nairobi street.
 */
export const SUPERBIKE_PAINT: readonly string[] = [
  '#d31326',
  '#123a86',
  '#f2f2ee',
  '#16181c',
  '#1a1a1e',
  '#e8e53c',
  '#f2600d',
  '#0f8f52',
]

export const BODA_PAINT: readonly string[] = [
  '#c62828',
  '#c62828',
  '#1f4e9c',
  '#16181c',
  '#e0a51a',
  '#2e7d32',
]

/**
 * How paintwork is patterned. A livery is two colours and one of these; the shader draws
 * the pattern (vehicles/view/vehicleMaterials.ts), so the numbers must not change.
 */
export const LIVERY = {
  /** One colour all over. */
  plain: 0,
  /** Slanted bars across the back two thirds. */
  slash: 1,
  /** A jagged edge rising from the skirts: flames, more or less. */
  flames: 2,
  /** Two-tone, parted along a wave. */
  split: 3,
  /** A patchwork of panels, the way airbrushed art reads from across the street. */
  blocks: 4,
  /** Zebra stripes. */
  zebra: 5,
} as const
export type LiveryPattern = (typeof LIVERY)[keyof typeof LIVERY]

export interface Livery {
  /** Paint, as sRGB hex. */
  base: string
  /** The second colour: the pattern, the wing, the name board and the lights down the skirts. */
  accent: string
  pattern: LiveryPattern
}

const plain = (base: string): Livery => ({ base, accent: base, pattern: LIVERY.plain })

/**
 * Nganyas are painted by hand, every one different, and the art is somebody's work: we
 * do not copy any of it. These are our own colour schemes in the same loud spirit.
 */
export const NGANYA_LIVERIES: readonly Livery[] = [
  { base: '#d6341f', accent: '#f6c21a', pattern: LIVERY.flames },
  { base: '#15171b', accent: '#19c2d8', pattern: LIVERY.slash },
  { base: '#1f4fa8', accent: '#f2f2ee', pattern: LIVERY.split },
  { base: '#6a2d91', accent: '#f08a1c', pattern: LIVERY.blocks },
  { base: '#f2c211', accent: '#15171b', pattern: LIVERY.slash },
  { base: '#1c8c4a', accent: '#f2f2ee', pattern: LIVERY.flames },
  { base: '#e2571e', accent: '#15171b', pattern: LIVERY.blocks },
  { base: '#f2f2ee', accent: '#d6341f', pattern: LIVERY.split },
  { base: '#101216', accent: '#e0245e', pattern: LIVERY.flames },
  { base: '#0f8f93', accent: '#f6c21a', pattern: LIVERY.slash },
  { base: '#b5121b', accent: '#f2f2ee', pattern: LIVERY.blocks },
  { base: '#27306f', accent: '#7ee04a', pattern: LIVERY.split },
]

/** The safari van outside every hotel: a 14-seater in zebra stripes. Rare on purpose. */
export const SAFARI_VAN: Livery = { base: '#f1f1ec', accent: '#16181c', pattern: LIVERY.zebra }

/**
 * Every way each kind can be painted. A vehicle stores an index into its kind's list.
 * Cars, bodas and working matatus are one colour; the art is on the nganyas.
 */
export const LIVERIES: Record<VehicleKind, readonly Livery[]> = {
  car: CAR_PAINT.map(plain),
  boda: BODA_PAINT.map(plain),
  superbike: SUPERBIKE_PAINT.map(plain),
  matatu: [...MATATU_PAINT.map(plain), SAFARI_VAN],
  nganya: NGANYA_LIVERIES,
}

/**
 * What a nganya is called, on its name board and in the HUD. Everyday Swahili and Sheng
 * words (fire, thunder, lion, crew), not the names of real matatus.
 */
export const NGANYA_NAMES: readonly string[] = [
  'Moto',
  'Radi',
  'Simba',
  'Mbogi',
  'Noma',
  'Kali',
  'Nyota',
  'Rieng',
  'Shwari',
  'Dunda',
  'Tufani',
  'Chui',
  'Fiti',
  'Wazi',
  'Kifaru',
  'Ngoma',
  'Bazenga',
  'Mwewe',
]

/** How many of each kind the city holds at most. Keeps slow phones out of trouble. */
export const FLEET_LIMITS: Record<VehicleKind, number> = {
  car: 240,
  boda: 70,
  // Rare on purpose. A liter bike parked outside KICC is a sighting, not traffic; finding one is
  // the reward for looking, and the city would stop feeling like Nairobi if there were twenty.
  superbike: 6,
  matatu: 46,
  nganya: 30,
}
