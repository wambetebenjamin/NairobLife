/**
 * Which uploaded person is which, and which of their bones the walk runs on.
 *
 * This file knows nothing about three.js, React or glTF on purpose: it is a table and two lookups,
 * so `scripts/character-rig.test.ts` can check it against the shipped `.glb` files in plain Node
 * before a figure is ever mounted. A missing bone name is the kind of bug that shows up as a person
 * standing like a statue while their feet slide down the road — invisible in a screenshot of a
 * street seen from a car, and obvious the moment a bone is measured.
 */
/* The two folders the uploaded people are served from. `DRIVE_FOLDER` is `LITE` from ./parts, which
 * is not imported here because that module pulls in three.js and this one must stay loadable by a
 * Node test. */
const DRIVE_FOLDER = '/assets/drive/lite/'
const PEOPLE_FOLDER = '/assets/characters/'

/**
 * Everyone the streets can walk, in the order the crowd is handed them.
 *
 * The four `drive/lite` figures are the ones the car game shipped with: a rigged mannequin, one
 * texture, and no face, so the eyes this file builds are the only ones they will ever have. Rosa
 * is different in kind — a full figure with her own eyes, brows, lashes and teeth painted on her —
 * and she is the reason `resolveRig` exists: her skeleton calls her bones `upperarm01.L` and
 * `root`, and a walk built on `LeftArm` and `Hips` would find nothing to move and leave her
 * standing like a statue while her feet slid down the street.
 */
export const FIGURES = [
  { name: 'man', url: `${DRIVE_FOLDER}man.glb`, height: 1.76 },
  { name: 'p3', url: `${DRIVE_FOLDER}p3.glb`, height: 1.66 },
  { name: 'p1', url: `${DRIVE_FOLDER}p1.glb`, height: 1.4 },
  { name: 'p2', url: `${DRIVE_FOLDER}p2.glb`, height: 1.68 },
  { name: 'rosa', url: `${PEOPLE_FOLDER}rosa.glb`, height: 1.7 },
] as const

export const CHARACTERS = FIGURES.map((figure) => figure.name)
/** Standing height of each, in metres. */
export const HEIGHTS = FIGURES.map((figure) => figure.height)

/**
 * The bones a walk needs, and every name the shipped rigs use for them.
 *
 * Two houses of bone names are in the game: the Unreal-style `Hips / LeftUpLeg / LeftFoot` the
 * drive figures came with, and Daz Studio's `root / pelvis.L / upperleg01.L / foot.L` that rosa
 * carries. Each role lists its candidates in preference order, and matching is case-insensitive
 * because `upperarm01.L` is spelled `.L` by one exporter and `.l` by another.
 *
 * A limb needs two: the joint to turn, and the next one down the chain, which is what tells the
 * rig which way that limb hangs at rest. Both figures name the *primary* bone of each segment, so
 * turning `upperarm01.L` takes `upperarm02.L`, the forearm and the hand with it — the 02 bones are
 * twist links and are left exactly as they were modelled.
 */
export const RIG = {
  hips: ['hips', 'pelvis', 'root'],
  // The bone that carries the torso: whichever of the spine links hangs off the hips.
  spine: ['spine02', 'spine01', 'spine', 'spine05', 'spine04', 'spine03'],
  head: ['head', 'headbone'],
  armL: ['leftarm', 'upperarm01.l', 'arm.l'],
  elbowL: ['leftforearm', 'lowerarm01.l', 'forearm.l'],
  handL: ['lefthand', 'wrist.l', 'hand.l'],
  armR: ['rightarm', 'upperarm01.r', 'arm.r'],
  elbowR: ['rightforearm', 'lowerarm01.r', 'forearm.r'],
  handR: ['righthand', 'wrist.r', 'hand.r'],
  thighL: ['leftupleg', 'upperleg01.l', 'thigh.l'],
  kneeL: ['leftleg', 'lowerleg01.l', 'shin.l'],
  footL: ['leftfoot', 'foot.l', 'ankle.l'],
  thighR: ['rightupleg', 'upperleg01.r', 'thigh.r'],
  kneeR: ['rightleg', 'lowerleg01.r', 'shin.r'],
  footR: ['rightfoot', 'foot.r', 'ankle.r'],
} as const

/** Which bone in a file answers to each role. A name this file cannot find is a limb that will
 * not move, so the answer is kept as a name and can be checked against the real files. */
export type Rig = { -readonly [Role in keyof typeof RIG]?: string }

/**
 * Name the bones of one figure, from its (name, parent) pairs.
 *
 * `spine` is the only role chosen by position rather than by name, because a rig can have four
 * bones called Spine and only one of them hangs off the hips: that is the one whose lean carries
 * the whole upper body. If no spine link is a direct child of the hips, the first that exists is
 * taken, which is what a rig with a single spine bone needs.
 */
export function resolveRig(nodes: readonly { name: string; parent?: string }[]): Rig {
  const byLower = new Map<string, { name: string; parent?: string }>()
  for (const node of nodes) {
    if (!node.name) continue
    if (!byLower.has(node.name.toLowerCase())) byLower.set(node.name.toLowerCase(), node)
  }
  const exists = (candidate: string): { name: string; parent?: string } | undefined =>
    byLower.get(candidate)
  /** Parents are matched the same way names are: whatever case the exporter used. */
  const parentOf = (node: { parent?: string }): string | undefined => node.parent?.toLowerCase()
  const rig: Rig = {}
  for (const role of Object.keys(RIG) as (keyof typeof RIG)[]) {
    if (role === 'spine') continue
    const hit = RIG[role].map(exists).find(Boolean)
    if (hit) rig[role] = hit.name
  }
  const hips = rig.hips?.toLowerCase()
  const spine =
    RIG.spine.map(exists).find((node) => node && hips && parentOf(node) === hips) ??
    RIG.spine.map(exists).find(Boolean)
  if (spine) rig.spine = spine.name
  return rig
}

/** The parts of a bone or mesh name, whatever casing or separator the exporter used. */
function wordsIn(name: string): string[] {
  return name
    .split(/[^A-Za-z0-9]+/)
    .flatMap((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(' '))
    .map((word) => word.toLowerCase())
    .filter(Boolean)
}

/**
 * True when the figure already has a face.
 *
 * Rosa's file ships `rosa_eyes`, `rosa_brows`, `rosa_lashes` and `rosa_teeth`, and her skeleton has
 * an `eye.L` to put them in motion. Gluing a pair of procedural spheres over painted eyes is the
 * marble-eyes bug back again, so a figure that carries its own keeps its own. The `drive/lite`
 * mannequins name no eye anything, and they get the built faces exactly as before.
 */
export function paintsOwnFace(names: Iterable<string>): boolean {
  const own = new Set(['eye', 'eyes', 'eyeball', 'brow', 'brows', 'eyebrow', 'eyebrows', 'lash', 'lashes', 'eyelash', 'eyelashes', 'teeth', 'tooth', 'iris', 'pupil'])
  for (const name of names) for (const word of wordsIn(name)) if (own.has(word)) return true
  return false
}
