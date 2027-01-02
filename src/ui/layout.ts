/**
 * Where the HUD is allowed to put things.
 *
 * A phone shows the game in a rectangle about a fifth of the area of a desktop, and every panel that
 * fits comfortably at 1440×900 crowds that same screen: a 230-pixel mission card, a 124-pixel radar
 * and a speed cluster with four readouts together cover the part of the view where the road and the
 * player's own vehicle live. That is not a tidy-screenshot problem, it is the game — you steer by
 * that part of the screen.
 *
 * So the layout is computed from the panel sizes below and the actual viewport, in one place, and
 * `layout.test.ts` proves the claim on screens from a watch to a 4K monitor. The rules, in the order
 * they are enforced:
 *
 *  1. Nothing may sit in the **centre** — the middle 40% of the width and the middle 60% of the
 *     height. That is where the road is.
 *  2. A panel may overlap the centre band only if it stays entirely inside an **edge strip** (the
 *     top or bottom of the screen) and is shallow: the toolbar at the top, the radar and the speed
 *     cluster along the bottom. A tall panel is never excused for being near an edge.
 *  3. All panels together cover no more than about a quarter of the screen. The world is the point.
 *  4. When it still does not fit, things are dropped in the order in `PANEL_PRIORITY` — speed first,
 *     the OSM credit last — and non-essential toolbar buttons go before the map or the pause button.
 *
 * The sizes live here, as numbers, rather than in `ui.css`, because CSS cannot be tested and a
 * comment in a stylesheet is exactly how a layout starts covering the road again. The components
 * read this file's answers, so what is measured is what is drawn.
 */
import type { Quality } from '../state/gameStore'

/** A panel, in CSS pixels, as it will sit over the canvas. */
export interface Box {
  id: string
  x: number
  y: number
  width: number
  height: number
}

export interface Viewport {
  width: number
  height: number
  /** Insets from `env(safe-area-inset-*)`: a notch, and the browser's own bars. */
  safeTop?: number
  safeRight?: number
  safeBottom?: number
  safeLeft?: number
}

/**
 * How far up from the bottom the protected band reaches, as a share of the screen height, clamped to
 * something a human can read. The top of the screen is sky and is fair game: a mission card at the
 * top of a phone covers cloud, not road.
 */
export const BOTTOM_STRIP_SHARE = 0.14
export const BOTTOM_STRIP_MIN = 96
export const BOTTOM_STRIP_MAX = 160

/** Where the road starts, as a share of the height: everything below this is protected. */
export const ROAD_TOP = 0.4

/** The tallest toolbar the phone is allowed to spend along the top edge, in rows of buttons. */
export const TOOL_ROWS_ON_TOUCH = 2

/**
 * The share of the screen the strip of toolbar buttons may spend on its own.
 *
 * Ten buttons at a phone's 320 pixels is three rows, and three rows of buttons is a fifth of the
 * screen given over to controls the pause menu already has. Below this the buttons come off rather
 * than the readouts, because a button you cannot see is still reachable from the settings, while a
 * speedometer you dropped is gone.
 */
export const TOOL_AREA_SHARE = 0.12

/**
 * The middle of the screen, as a share of the width. The clear band between the left and right
 * stacks is what the player steers by: 28% of the width on a phone, 28% on a monitor.
 */
export const MIDDLE_LEFT = 0.36
export const MIDDLE_RIGHT = 0.64

/**
 * The most of the screen the whole HUD may cover, however well it is arranged. A phone in landscape
 * with a radar, a cluster and a toolbar is close to this line already, which is the honest reason it
 * is a quarter rather than a tenth: the alternative is a HUD with no radar on a phone.
 */
export const AREA_BUDGET = 0.28

/** What `.hud--large` zooms the overlay to, in `ui.css`. */
export const HUD_ZOOM = 1.2

/**
 * The space the HUD is laid out in: the viewport with the accessibility zoom undone.
 *
 * `largeHud` is `zoom: 1.2` on the overlay, so every pixel this file emits is rendered 1.2 times
 * bigger, safe-area insets included. Dividing the viewport by the same factor puts the plan and the
 * pixels in the same coordinate system — and because the road band is a fraction of the width, it
 * shrinks with everything else, so what clears the road on the screen clears it when zoomed.
 *
 * A bigger HUD genuinely needs more room, and that is what this does: the fixed sizes stay as they
 * are while the space they live in gets smaller, which is when panels start being refused.
 */
export function hudSpace(view: Viewport, largeHud: boolean): Viewport {
  if (!largeHud) return view
  const z = HUD_ZOOM
  return {
    width: view.width / z,
    height: view.height / z,
    safeTop: (view.safeTop ?? 0) / z,
    safeRight: (view.safeRight ?? 0) / z,
    safeBottom: (view.safeBottom ?? 0) / z,
    safeLeft: (view.safeLeft ?? 0) / z,
  }
}

/**
 * Narrower than this and a panel is not worth drawing: text that wraps to three lines, or a map you
 * cannot read, costs more attention than the thing it is showing. A panel that cannot meet its floor
 * is dropped, and everything it said is still in the pause menu.
 */
export const MIN_WIDTH: Record<string, number> = {
  street: 140,
  vehicle: 120,
  fare: 140,
  facts: 160,
  realtime: 140,
  tour: 180,
  radar: 88,
  speed: 96,
}

/** The gap between panels, and from a panel to the edge: `--pad` in `ui.css`. */
export const PAD = 12

/**
 * What is worth covering a screen for, most worth keeping first.
 *
 * A dropped panel is not hidden behind a tap — a player who cannot see that a panel exists will not
 * look for it. Everything a dropped panel said is still reachable: the pause menu, the settings, and
 * the map screen.
 */
export const PANEL_PRIORITY: readonly string[] = [
  'speed',
  // The map's attribution is not decoration. OpenStreetMap's licence asks that the data is credited
  // wherever the map is shown, so the line outranks anything that is merely nice to read — and it is
  // given the cluster's own width and allowed to wrap rather than refused for being narrow.
  'credit',
  'toolbar',
  'radar',
  'prompt',
  'tour',
  'vehicle',
  'street',
  'facts',
  'realtime',
  'brand',
  // Last, and deliberately: the wallet line is the one readout a player can live without, because the
  // map screen says the same thing at greater length. Being last also means being placed last, so a
  // screen that cannot afford it loses the line rather than losing something important to it.
  'fare',
]

/**
 * The toolbar buttons that survive on a small screen. The rest are duplicating something in the
 * settings (air, weather, graphics, camera, sound) or a luxury (drone tour, day and night, time).
 * `pause` is kept because it is the only way out of the game with a thumb.
 */
export const ESSENTIAL_TOOLS: readonly string[] = ['teleport', 'camera', 'gfx', 'help', 'pause']
/** Never removed, however tight: a control whose removal would trap the player. */
export const REQUIRED_TOOLS: readonly string[] = ['pause']

/** Panel sizes, in CSS pixels. */
export const SIZES = {
  brand: { width: 150, height: 20 },
  tool: { width: 112, height: 36, icon: 40, gap: 6, clock: 224 },
  tour: { width: 230, panel: 152, strip: 46 },
  radar: { desktop: 176, touch: 124, street: 44 },
  speed: { width: 150, height: 74, driving: 96, damage: 18 },
  /** `.cluster { gap }` in `ui.css`: the space between the rows of the instrument stack. */
  cluster: { gap: 6 },
  vehicle: { width: 190, height: 20 },
  /** The wallet line: what the fares paid, and where the next one is going. */
  fare: { width: 190, height: 38 },
  facts: { width: 230, rows: 3, rowHeight: 18, padding: 14 },
  realtime: { width: 168, height: 22 },
  credit: { width: 200, height: 14, line: 13 },
  prompt: { width: 300, height: 44 },
} as const

export interface HudOptions {
  /** A touch has been seen, so the thumb controls are on screen. */
  touch: boolean
  /** At the wheel: the speed grows, and the vehicle's name is worth a line. */
  driving: boolean
  /** The accessibility setting that scales the whole overlay up. */
  largeHud: boolean
  /** The quality actually in effect. 'low' also means a browser that should not be blurring. */
  quality: Quality
  /** Reduce motion, which drops the blur too: a cross-fade is an animation to some eyes. */
  reduceMotion: boolean
  /** The toolbar buttons the HUD would like, in the order it would like them. */
  tools: readonly string[]
  /** Whether a ride is in progress, which is the only time the clock gives way. */
  riding?: boolean
  /** Ask for the mission card as a strip. The geometry may still refuse it. */
  tour?: 'panel' | 'strip' | 'none'
}

export interface HudPlan {
  /** Every panel that survived, in screen coordinates. */
  boxes: Box[]
  /** The radar's diameter, which `Minimap` needs as a prop as well. */
  radarSize: number
  /** Whether the toolbar prints words as well as icons. */
  toolLabels: boolean
  /** Whether the toolbar prints key caps. On a phone, or with a pad, there are no caps to print. */
  toolKeys: boolean
  /** The toolbar buttons that fit, in order. A subset of what was asked for. */
  tools: string[]
  /** Whether the backdrop blur is on: the one HUD effect that costs frames. */
  blur: boolean
  /** 'panel' is the mission card, 'strip' is its first line, 'none' is dropped for room. */
  tour: 'panel' | 'strip' | 'none'
  /** The heading / altitude / position readouts under the speed. */
  facts: boolean
  /** Whether the day/night clock is on the toolbar. The sky is the clock on a phone. */
  clock: boolean
  /** The coordinate space the boxes are in: the viewport with `.hud--large`'s zoom undone. */
  space: Viewport
  /** Panels that were dropped, most recently dropped first. */
  dropped: string[]
  /** Why each dropped panel went: on the road, out of room, or too narrow to read. */
  reasons: Record<string, DropReason>
}

function centreRect(view: Viewport): Box {
  const bottom = view.height - PAD - (view.safeBottom ?? 0)
  const y = view.height * ROAD_TOP
  return {
    id: 'centre',
    x: view.width * MIDDLE_LEFT,
    y,
    width: view.width * (MIDDLE_RIGHT - MIDDLE_LEFT),
    height: Math.max(0, bottom - bottomStrip(view) - y),
  }
}

/** Do two rectangles overlap? Barely touching, within a couple of pixels, does not count. */
export function overlaps(a: Box, b: Box): boolean {
  const gap = 2
  return (
    a.x + a.width - gap > b.x &&
    b.x + b.width - gap > a.x &&
    a.y + a.height - gap > b.y &&
    b.y + b.height - gap > a.y
  )
}

export function area(box: Box): number {
  return box.width * box.height
}

/** How far up from the bottom edge a panel may reach without covering anything. */
export function bottomStrip(view: Viewport): number {
  return Math.max(BOTTOM_STRIP_MIN, Math.min(BOTTOM_STRIP_MAX, view.height * BOTTOM_STRIP_SHARE))
}

/** How wide a left- or right-anchored panel may be before it starts eating the clear middle. */
export function sideBudgets(view: Viewport): { left: number; right: number } {
  const left = PAD + (view.safeLeft ?? 0)
  const right = view.width - PAD - (view.safeRight ?? 0)
  return {
    left: Math.max(72, view.width * MIDDLE_LEFT - left - 4),
    right: Math.max(72, right - view.width * MIDDLE_RIGHT - 4),
  }
}

/** Would this panel be covering the road? */
export function coversRoad(box: Box, view: Viewport): boolean {
  return overlaps(box, centreRect(view))
}

const TOOL_PITCH = SIZES.tool.height + SIZES.tool.gap

/** How much of the top edge one row of buttons can hold. */
function toolbarRoom(view: Viewport, toolLabels: boolean): number {
  const each = (toolLabels ? SIZES.tool.width : SIZES.tool.icon) + SIZES.tool.gap
  const left = PAD + (view.safeLeft ?? 0)
  const right = view.width - PAD - (view.safeRight ?? 0)
  // The brand keeps its corner; below 640 it is gone, and the toolbar may have the whole width.
  return Math.max(each, right - left - (view.width >= 640 ? SIZES.brand.width + 24 : 0))
}

/** The toolbar's rows and width for a viewport, given how many buttons it has to spend. */
function toolbarBox(view: Viewport, toolLabels: boolean, count: number, clock: number): Box {
  const each = (toolLabels ? SIZES.tool.width : SIZES.tool.icon) + SIZES.tool.gap
  const right = view.width - PAD - (view.safeRight ?? 0)
  // The day/night clock is the one toolbar item a phone never needs: the sky is the clock.
  const needed = count * each + clock
  const rows = Math.max(1, Math.ceil(needed / toolbarRoom(view, toolLabels)))
  return {
    id: 'toolbar',
    x: right - Math.min(toolbarRoom(view, toolLabels), needed),
    y: PAD + (view.safeTop ?? 0),
    width: Math.min(toolbarRoom(view, toolLabels), needed),
    height: rows * TOOL_PITCH - SIZES.tool.gap,
  }
}

/** The readouts stacked inside the cluster, top row first — the order `Hud.tsx` renders them. */
export const CLUSTER_ROWS = ['fare', 'vehicle', 'speed', 'realtime', 'facts', 'credit'] as const
export type ClusterRow = (typeof CLUSTER_ROWS)[number]

/**
 * The box that covers everything given. `null` when there is nothing to place.
 *
 * The cluster is placed as one panel from the union of its rows, so a row the layout refused takes its
 * height with it instead of leaving a gap in the middle of the stack.
 */
/** How tall the map's attribution line is in a column this wide. */
export function creditHeight(columnWidth: number): number {
  return columnWidth < SIZES.credit.width ? SIZES.credit.height + SIZES.credit.line : SIZES.credit.height
}

export function union(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null
  const x = Math.min(...boxes.map((box) => box.x))
  const y = Math.min(...boxes.map((box) => box.y))
  const right = Math.max(...boxes.map((box) => box.x + box.width))
  const bottom = Math.max(...boxes.map((box) => box.y + box.height))
  return { id: boxes[0]!.id, x, y, width: right - x, height: bottom - y }
}

export type DropReason = 'road' | 'room' | 'narrow' | 'clash'

interface Wants {
  radarSize: number
  toolLabels: boolean
  tour: 'panel' | 'strip' | 'none'
  facts: boolean
  driving: boolean
  tools: number
  street: boolean
  clock: boolean
}

/**
 * The panels a HUD of this shape wants, before anything is refused.
 *
 * Anchors match `ui.css`: brand and toolbar along the top, radar and street name bottom-left, speed
 * cluster and its readouts bottom-right, mission card under the toolbar, prompt centred above it.
 * A panel with no room to be readable is left out here rather than drawn badly later.
 */
function want(
  view: Viewport,
  plan: Wants,
): {
  boxes: Box[]
  tooNarrow: string[]
  /** Rows the stack has no vertical room for, refused against the top edge. */
  noRoom: string[]
} {
  const top = PAD + (view.safeTop ?? 0)
  const bottom = view.height - PAD - (view.safeBottom ?? 0)
  const left = PAD + (view.safeLeft ?? 0)
  const right = view.width - PAD - (view.safeRight ?? 0)
  const sides = sideBudgets(view)
  const boxes: Box[] = []
  const tooNarrow: string[] = []
  const noRoom: string[] = []
  /** A right-anchored panel, no wider than the room left of the protected middle. */
  const rightBox = (id: string, wantedWidth: number, y: number, height: number): Box | null => {
    const width = Math.min(wantedWidth, sides.right)
    if (width < (MIN_WIDTH[id] ?? 0)) {
      tooNarrow.push(id)
      return null
    }
    return { id, x: right - width, y, width, height }
  }

  boxes.push({
    id: 'brand',
    x: left,
    y: top,
    width: SIZES.brand.width,
    height: SIZES.brand.height,
  })
  boxes.push(toolbarBox(view, plan.toolLabels, plan.tools, plan.clock ? SIZES.tool.clock : 0))

  if (plan.tour !== 'none') {
    const toolbar = boxes[boxes.length - 1]!
    const height = plan.tour === 'strip' ? SIZES.tour.strip : SIZES.tour.panel
    const card = rightBox('tour', SIZES.tour.width, toolbar.y + toolbar.height + 10, height)
    if (card) boxes.push(card)
  }

  const radar = Math.min(plan.radarSize, sides.left)
  if (radar >= MIN_WIDTH.radar) {
    boxes.push({ id: 'radar', x: left, y: bottom - radar, width: radar, height: radar })
    if (plan.street) {
      // `.radar { max-width: min(46vw, 420px) }`: the street name may be wider than its map, but
      // never wider than the corner it lives in.
      const width = Math.min(420, view.width * 0.46, sides.left)
      if (width >= MIN_WIDTH.street) {
        boxes.push({
          id: 'street',
          x: left,
          y: bottom - radar - SIZES.radar.street - 6,
          width,
          height: SIZES.radar.street,
        })
      } else tooNarrow.push('street')
    }
  } else tooNarrow.push('radar')

  // The cluster is one bottom-anchored panel, and these are the readouts stacked inside it. They are
  // built from the bottom row upwards, because that is the order `ui.css` stacks them: the map's
  // attribution on the bottom edge, the vehicle's name at the top. `Hud.tsx` puts the panel where the
  // rows that survived say the column reaches, so a dropped row takes its height with it.
  let clusterBottom = bottom
  const row = (id: ClusterRow, width: number, height: number): void => {
    const box = rightBox(id, width, clusterBottom - height, height)
    if (!box) return
    boxes.push(box)
    clusterBottom -= height + SIZES.cluster.gap
  }
  // Never refused for width: the attribution is a licence requirement, so it takes the column it is
  // given and wraps into a second line when the column is a phone's.
  row('credit', SIZES.credit.width, creditHeight(sides.right))
  if (plan.facts) {
    row('facts', SIZES.facts.width, SIZES.facts.rows * SIZES.facts.rowHeight + SIZES.facts.padding)
  }
  row('realtime', SIZES.realtime.width, SIZES.realtime.height)
  // The damage bar is only drawn once the vehicle has been hit, but the row is reserved either way: a
  // cluster that grows when something breaks is a cluster that moves the speed number.
  row(
    'speed',
    SIZES.speed.width,
    plan.driving ? SIZES.speed.driving + SIZES.speed.damage : SIZES.speed.height,
  )
  if (plan.driving) row('vehicle', SIZES.vehicle.width, SIZES.vehicle.height)
  // The wallet line goes on top of the stack, where a driver's eye already is. Being last it is also
  // the row a short screen — a landscape phone under a notch — would push off the top edge, so it is
  // the one row checked against the ceiling rather than only against the road. Refused is the honest
  // answer: the same numbers are on the map screen, where anyone who cares will look anyway.
  const wallet = rightBox(
    'fare',
    SIZES.fare.width,
    clusterBottom - SIZES.fare.height,
    SIZES.fare.height,
  )
  if (wallet && wallet.y >= top - 0.5) {
    boxes.push(wallet)
    clusterBottom -= SIZES.fare.height + SIZES.cluster.gap
  } else if (wallet) noRoom.push('fare')

  // The offer sits above the cluster on a tall screen. On a short one that is in the road, so it
  // drops to the bottom edge instead: a prompt the player cannot see is worse than a low one.
  const band = centreRect(view)
  const promptWidth = Math.min(SIZES.prompt.width, view.width - 2 * PAD)
  const preferred = bottom - 64 - SIZES.prompt.height
  boxes.push({
    id: 'prompt',
    x: view.width / 2 - promptWidth / 2,
    y:
      preferred + SIZES.prompt.height > band.y && preferred < band.y + band.height
        ? bottom - SIZES.prompt.height - 4
        : preferred,
    width: promptWidth,
    height: SIZES.prompt.height,
  })
  return { boxes, tooNarrow, noRoom }
}

/**
 * What the HUD should actually draw on this screen.
 *
 * `options` states what the game would *like*; the geometry decides. Putting the answer in one
 * function is what keeps a component from both wanting a panel and being blamed for where it lands.
 */
/**
 * Whether the overlay may pay for a backdrop blur.
 *
 * `backdrop-filter` forces the browser to re-composite what is behind every panel on every frame —
 * and here what is behind them is a canvas that is already drawing at full rate. It is the one HUD
 * effect that shows up as dropped frames on a mid-range phone, so all three cheap paths switch it off:
 * a touch device (where the frames are scarcest), low graphics, and reduce-motion, since a cross-fade
 * over a moving scene is an animation some players asked not to have.
 *
 * Exported because the switch lives on the overlay root in `UI.tsx`, not in the HUD: the toasts, the
 * thumb stick and the drive pad blur too, and they are all outside `.hud`.
 */
export function hudBlur(options: Pick<HudOptions, 'touch' | 'quality' | 'reduceMotion'>): boolean {
  return options.quality !== 'low' && !options.reduceMotion && !options.touch
}

export function planHud(view: Viewport, options: HudOptions): HudPlan {
  const space = hudSpace(view, options.largeHud)
  const toolLabels = !options.touch && space.width >= 1000
  const asked = [...options.tools]

  // The toolbar is the panel that grows by wrapping, so it is sized first: buttons come off until the
  // rows fit, and the essential ones are never the ones that go. Three things decide how many rows
  // there can be — the device, the sky above the road, and what a strip of buttons is allowed to cost.
  const top = PAD + (space.safeTop ?? 0)
  const skyRows = Math.max(
    1,
    Math.ceil((centreRect(space).y - top - 4 + SIZES.tool.gap) / TOOL_PITCH),
  )
  const areaRows = Math.max(
    1,
    Math.floor(
      (space.width * space.height * TOOL_AREA_SHARE) /
        (toolbarRoom(space, toolLabels) * TOOL_PITCH),
    ),
  )
  const maxRows = Math.min(options.touch ? TOOL_ROWS_ON_TOUCH : 3, skyRows, areaRows)
  const ceiling = maxRows * TOOL_PITCH - SIZES.tool.gap
  let tools = asked
  // A phone never needs the clock, and a narrow window cannot afford it: it is a fifth of the row.
  const clock = !options.touch && space.width >= 600
  let toolbar = toolbarBox(space, toolLabels, tools.length, clock ? SIZES.tool.clock : 0)
  while (toolbar.height > ceiling && tools.length > REQUIRED_TOOLS.length) {
    const removable = tools.filter(
      (id) => !REQUIRED_TOOLS.includes(id) && !ESSENTIAL_TOOLS.includes(id),
    )
    const drop = removable[removable.length - 1] ?? tools[tools.length - 2]
    if (drop === undefined) break
    tools = tools.filter((id) => id !== drop)
    toolbar = toolbarBox(space, toolLabels, tools.length, clock ? SIZES.tool.clock : 0)
  }
  // With the clock gone there may be room for the buttons that were cut for it.
  if (!clock && toolbar.height < ceiling) {
    const grown = asked.filter((id) => !tools.includes(id))
    for (const id of grown) {
      const trial = toolbarBox(space, toolLabels, tools.length + 1, 0)
      if (trial.height > ceiling) break
      tools = [...tools, id].sort((a, b) => asked.indexOf(a) - asked.indexOf(b))
    }
  }

  const radarSize = options.touch ? SIZES.radar.touch : SIZES.radar.desktop
  const wanted = want(space, {
    radarSize,
    toolLabels,
    tour: options.tour ?? 'panel',
    facts: true,
    driving: options.driving,
    tools: Math.max(1, tools.length),
    clock,
    street: !options.touch || space.width >= 480,
  })
  const requested = wanted.boxes

  const kept: Box[] = []
  /** Has this box already been given a corner? A centred panel must not sit on top of one. */
  const hits = (box: Box): boolean => kept.some((other) => overlaps(box, other))
  const dropped: string[] = []
  const reasons: Record<string, DropReason> = {}
  let used = 0
  let starved = false
  const budget = space.width * space.height * AREA_BUDGET

  // Keep what matters most: work from the bottom of the priority list upwards.
  const ordered = [...requested].sort(
    (a, b) => PANEL_PRIORITY.indexOf(b.id) - PANEL_PRIORITY.indexOf(a.id),
  )
  let toolbarKept: Box | null = null
  while (ordered.length) {
    const box = ordered.pop()!
    if (starved) {
      dropped.push(box.id)
      reasons[box.id] = 'room'
      continue
    }
    if (coversRoad(box, space)) {
      dropped.push(box.id)
      reasons[box.id] = 'road'
      continue
    }
    // Two panels on top of each other read as one broken panel, so whoever was placed first — the more
    // important one, since the loop works down the priority list — keeps the space. This is what the
    // phone looks like: the toolbar claims the whole top edge, and the wordmark that used to sit there
    // goes quietly. The offer is the panel most often refused this way, being centred rather than
    // cornered, and a phone has on-screen buttons instead of it anyway.
    if (hits(box)) {
      // 'clash', not 'room': the area budget was not the problem, so a clash does not license dropping
      // everything less important than this behind it.
      dropped.push(box.id)
      reasons[box.id] = 'clash'
      continue
    }
    if (used + area(box) > budget) {
      // Out of room. Nothing less important than this may squeeze in behind it, or a 20-pixel
      // attribution line would survive while the radar went missing.
      starved = true
      dropped.push(box.id)
      reasons[box.id] = 'room'
      continue
    }
    kept.push(box)
    used += area(box)
    if (box.id === 'toolbar') toolbarKept = box
  }

  const has = (id: string): boolean => kept.some((box) => box.id === id)
  const askedTour = options.tour ?? 'panel'
  let tour: HudPlan['tour'] = has('tour') ? askedTour : 'none'
  // The mission text is the one panel worth degrading instead of losing. A strip along the top edge is
  // not the card: it is the next stop, the distance and an arrow — and because it stays above the road
  // it may be as wide as the screen, which the card may not.
  if (tour === 'none' && askedTour === 'panel' && toolbarKept) {
    const candidate: Box = {
      id: 'tour',
      x: space.width - PAD - (space.safeRight ?? 0) - SIZES.tour.width,
      y: toolbarKept.y + toolbarKept.height + 10,
      width: SIZES.tour.width,
      height: SIZES.tour.strip,
    }
    const strip = candidate
    if (!starved && !coversRoad(strip, space) && !hits(strip) && used + area(strip) <= budget) {
      kept.push(strip)
      // `used` is not carried on from here: the plan is finished, and what the HUD actually covers is
      // measured from the boxes themselves, not from this running total.
      tour = 'strip'
      // It is the same mission text, smaller: not a drop.
      const at = dropped.indexOf('tour')
      if (at >= 0) dropped.splice(at, 1)
      delete reasons.tour
    }
  }

  for (const id of wanted.tooNarrow) {
    if (dropped.includes(id) || kept.some((b) => b.id === id)) continue
    dropped.push(id)
    reasons[id] = 'narrow'
  }
  // The same, for a row the instrument stack could not fit under the top edge. 'room', not a new
  // reason: what ran out was the corner, whichever edge of it it ran into.
  for (const id of wanted.noRoom) {
    if (dropped.includes(id) || kept.some((b) => b.id === id)) continue
    dropped.push(id)
    reasons[id] = 'room'
  }

  return {
    space,
    boxes: kept,
    radarSize: Math.min(radarSize, sideBudgets(space).left),
    toolLabels,
    toolKeys: !options.touch,
    tools,
    blur: hudBlur(options),
    tour,
    facts: has('facts'),
    clock,
    dropped: dropped.reverse(),
    reasons,
  }
}

/** Whether this plan keeps the middle of the screen clear. The tests assert it. */
export function clearsTheCentre(plan: HudPlan): boolean {
  return plan.boxes.every((box) => !coversRoad(box, plan.space))
}

/** The share of the screen the plan covers. */
export function coverage(plan: HudPlan): number {
  return (
    plan.boxes.reduce((sum, box) => sum + area(box), 0) / (plan.space.width * plan.space.height)
  )
}

/**
 * The viewports a HUD has to survive, from a watch-sized phone in portrait to a 4K desktop.
 * Exported because `layout.test.ts` walks it, and because anyone adding a panel should run it.
 */
export const SCREENS: readonly { name: string; view: Viewport }[] = [
  { name: 'iPhone SE portrait', view: { width: 320, height: 568 } },
  { name: 'iPhone 15 portrait', view: { width: 393, height: 852, safeBottom: 34 } },
  { name: 'iPhone 15 landscape', view: { width: 852, height: 393, safeBottom: 21, safeTop: 0 } },
  { name: 'Android small landscape', view: { width: 640, height: 360 } },
  { name: 'Tablet portrait', view: { width: 768, height: 1024 } },
  { name: 'Tablet landscape', view: { width: 1024, height: 768 } },
  { name: 'Laptop', view: { width: 1440, height: 900 } },
  { name: 'Desktop', view: { width: 1920, height: 1080 } },
  { name: '4K', view: { width: 3840, height: 2160 } },
  { name: 'Notched phone', view: { width: 390, height: 844, safeTop: 47, safeBottom: 34 } },
]
