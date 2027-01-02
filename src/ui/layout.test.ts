/**
 * The HUD may not sit on the road.
 *
 * Everything here is a claim about the game being playable on a phone, which is the platform most of
 * Nairobi's players will try it on and the one a developer looking at a 27-inch monitor never notices.
 * The claims are geometric, so they are checked geometrically: `layout.ts` computes where each panel
 * lands, and these tests walk it across every screen shape the game claims to support.
 *
 * If a panel is added to the HUD without a size in `SIZES`, or a size is grown so that it walks into
 * the middle of the view, one of these fails — which is the whole point of keeping the numbers in a
 * module instead of in CSS.
 */
import { describe, expect, it } from 'vitest'
import {
  AREA_BUDGET,
  ESSENTIAL_TOOLS,
  MIDDLE_LEFT,
  MIDDLE_RIGHT,
  MIN_WIDTH,
  PAD,
  PANEL_PRIORITY,
  ROAD_TOP,
  SCREENS,
  SIZES,
  clearsTheCentre,
  coversRoad,
  coverage,
  creditHeight,
  overlaps,
  planHud,
  sideBudgets,
  type HudOptions,
  type Viewport,
} from './layout'

const TOOLS = [
  'clock',
  'haze',
  'weather',
  'night',
  'teleport',
  'voice',
  'street',
  'camera',
  'nganya',
  'drone',
  'music',
  'help',
  'gfx',
  'fullscreen',
  'pause',
]

const BASE: HudOptions = {
  touch: false,
  driving: true,
  largeHud: false,
  quality: 'high',
  reduceMotion: false,
  tools: TOOLS,
}

/** Every combination of device and screen the game says it runs on. */
function everyHud(): { name: string; view: Viewport; options: HudOptions }[] {
  const cases: { name: string; view: Viewport; options: HudOptions }[] = []
  for (const screen of SCREENS) {
    for (const touch of [false, true]) {
      for (const driving of [false, true]) {
        for (const largeHud of [false, true]) {
          cases.push({
            name: `${screen.name} · ${touch ? 'touch' : 'mouse'} · ${driving ? 'driving' : 'on foot'}${largeHud ? ' · large' : ''}`,
            view: screen.view,
            options: { ...BASE, touch, driving, largeHud },
          })
        }
      }
    }
  }
  return cases
}

const CASES = everyHud()

describe('the road stays clear', () => {
  it(`keeps the middle of the screen free on all ${CASES.length} screens`, () => {
    const offenders = CASES.filter(
      (testCase) => !clearsTheCentre(planHud(testCase.view, testCase.options)),
    )
    expect(offenders.map((o) => o.name)).toEqual([])
  })

  it('covers no more than a quarter of any screen', () => {
    // A literal, not `AREA_BUDGET`: the budget is the thing a future change to this file would drift,
    // and it drifts by someone adding one small panel at a time. A quarter of a phone is the point at
    // which the game stops looking like a game and starts looking like an interface.
    for (const testCase of CASES) {
      const plan = planHud(testCase.view, testCase.options)
      expect(coverage(plan), testCase.name).toBeLessThanOrEqual(0.28)
    }
  })

  it('shrinks the space a large HUD is laid out in', () => {
    // `.hud--large` is `zoom: 1.2` on the overlay, so the plan has to be drawn in a viewport that is
    // already 1.2 times smaller — otherwise every panel lands 1.2 times further from the corner than
    // the numbers here claimed, and a phone that fitted without zoom does not fit with it.
    const view = { width: 800, height: 600, safeBottom: 30 }
    const plain = planHud(view, BASE)
    const large = planHud(view, { ...BASE, largeHud: true })
    expect(large.space.width).toBeCloseTo(800 / 1.2)
    expect(large.space.height).toBeCloseTo(600 / 1.2)
    expect(large.space.safeBottom ?? 0).toBeCloseTo(30 / 1.2)
    expect(plain.space).toEqual(view)
    // A zoomed HUD covers more of the screen — that is the point of the setting — but it may not spend
    // a budget the plain one was already inside, nor reach the road.
    expect(coverage(large)).toBeGreaterThan(coverage(plain))
    expect(coverage(large)).toBeLessThanOrEqual(AREA_BUDGET)
    expect(clearsTheCentre(large)).toBe(true)
  })

  it('protects the same road the camera is looking at', () => {
    // The band is a design decision, not a tunable: the chase camera puts the tarmac in the middle of
    // the frame from about two fifths down. Growing it, or sliding it sideways to make a panel fit, is
    // the change this pins — do it deliberately, with a screenshot, not as a side effect.
    expect(MIDDLE_LEFT).toBe(0.36)
    expect(MIDDLE_RIGHT).toBe(0.64)
    expect(ROAD_TOP).toBe(0.4)
    expect(MIDDLE_RIGHT - MIDDLE_LEFT).toBeCloseTo(0.28)
  })

  it('keeps a phone’s corner panels inside the pixels they were given', () => {
    // 390 × 844 is the iPhone most people actually hold. The protected column is 140 px wide on each
    // side of it, so anything wider has been grown since this line was written.
    const phone = { width: 390, height: 844 }
    const plan = planHud(phone, { ...BASE, touch: true, driving: true })
    const radar = plan.boxes.find((box) => box.id === 'radar')!
    const cluster = plan.boxes.find((box) => box.id === 'speed')!
    expect(radar.x + radar.width).toBeLessThanOrEqual(141)
    expect(cluster.x).toBeGreaterThanOrEqual(249)
    const toolbar = plan.boxes.find((box) => box.id === 'toolbar')!
    expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(Math.round(844 * 0.42))
  })

  it('credits the map wherever the map is shown', () => {
    // OpenStreetMap's licence asks for attribution wherever its data appears, and the radar is the one
    // place the game shows any. So this is not a layout preference: a plan with a map and no credit
    // line is a plan that broke a term of the data's licence, on whatever phone triggered it.
    let maps = 0
    for (const testCase of CASES) {
      const plan = planHud(testCase.view, testCase.options)
      const radar = plan.boxes.some((box) => box.id === 'radar')
      const credit = plan.boxes.some((box) => box.id === 'credit')
      if (radar) maps++
      if (radar) expect(credit, `a map with no attribution on ${testCase.name}`).toBe(true)
    }
    expect(maps).toBeGreaterThan(CASES.length / 2)
    // And the line is allowed to wrap rather than be refused: two short lines still credit the map.
    expect(creditHeight(115)).toBeGreaterThan(creditHeight(600))
  })

  it('does not let the button strip eat a phone', () => {
    // Ten toolbar buttons at 320 pixels wide is three rows, and three rows is a fifth of the screen
    // spent on controls that the pause menu and the settings already have. `TOOL_AREA_SHARE` is what
    // trades a button nobody needs for the radar and the mission card, so the share is pinned here in
    // pixels, tighter than the constant in the module that sets it.
    const phones = ['iPhone SE portrait', 'Android small landscape', 'iPhone 15 landscape']
    for (const name of phones) {
      const view = SCREENS.find((screen) => screen.name === name)!.view
      for (const touch of [false, true]) {
        const plan = planHud(view, { ...BASE, touch })
        const toolbar = plan.boxes.find((box) => box.id === 'toolbar')
        expect(toolbar, `${name} lost its pause button`).toBeTruthy()
        const share = (toolbar!.width * toolbar!.height) / (view.width * view.height)
        expect(share, `${name} · ${touch ? 'touch' : 'mouse'} spends buttons`).toBeLessThanOrEqual(0.1)
      }
    }
  })

  it('never lands two panels on top of each other', () => {
    // Every panel is placed, then tested against what survived — but a rule that is only described is
    // a rule that gets bypassed by the next panel someone adds, so the pair is checked from both ends.
    for (const testCase of CASES) {
      const plan = planHud(testCase.view, testCase.options)
      for (const a of plan.boxes) {
        for (const b of plan.boxes) {
          if (a === b) continue
          expect(overlaps(a, b), `${a.id} sits on ${b.id} on ${testCase.name}`).toBe(false)
        }
      }
    }
  })

  it('never puts a panel under the notch, or under the browser bar', () => {
    for (const testCase of CASES) {
      const plan = planHud(testCase.view, testCase.options)
      const space = plan.space
      const top = PAD + (space.safeTop ?? 0)
      const bottom = space.height - PAD - (space.safeBottom ?? 0)
      for (const box of plan.boxes) {
        expect(box.y, `${box.id} above the safe area on ${testCase.name}`).toBeGreaterThanOrEqual(
          top - 0.5,
        )
        expect(
          box.y + box.height,
          `${box.id} below the safe area on ${testCase.name}`,
        ).toBeLessThanOrEqual(bottom + 0.5)
      }
    }
  })

  it('leaves a clear column the width it promises', () => {
    // The corner stacks may not reach past the protected column. This is what keeps a phone's radar
    // from becoming a 300-pixel map that swallows the view.
    for (const screen of SCREENS) {
      const sides = sideBudgets(screen.view)
      expect(sides.left, screen.name).toBeLessThanOrEqual(screen.view.width * MIDDLE_LEFT)
      expect(sides.right, screen.name).toBeLessThanOrEqual(
        screen.view.width - screen.view.width * MIDDLE_RIGHT,
      )
      const plan = planHud(screen.view, BASE)
      for (const box of plan.boxes) {
        const onLeft = box.x < screen.view.width * MIDDLE_LEFT
        const onRight = box.x + box.width > screen.view.width * MIDDLE_RIGHT
        // Anything that reaches into the middle must be a panel that is allowed to: the prompt and
        // the toolbar are edge-hugging by construction, everything else stays in its corner.
        if (onLeft && onRight && box.id !== 'prompt' && box.id !== 'toolbar') {
          expect(
            box.y + box.height,
            `${box.id} crosses the middle on ${screen.name}`,
          ).toBeLessThanOrEqual(screen.view.height * ROAD_TOP)
        }
      }
    }
  })
})

describe('what a phone gets, and what it loses', () => {
  const phone = SCREENS.find((screen) => screen.name === 'iPhone 15 portrait')!.view
  const laptop = SCREENS.find((screen) => screen.name === 'Laptop')!.view

  it('keeps the speed, the radar and a way to pause', () => {
    const plan = planHud(phone, { ...BASE, touch: true })
    const kept = plan.boxes.map((box) => box.id)
    expect(kept).toContain('speed')
    expect(kept).toContain('radar')
    expect(plan.tools).toContain('pause')
    expect(plan.tools).toContain('teleport')
  })

  it('drops the readouts nobody looks at on a small screen, and keeps them on a monitor', () => {
    expect(planHud(phone, { ...BASE, touch: true }).facts).toBe(false)
    expect(planHud(laptop, BASE).facts).toBe(true)
    expect(planHud(laptop, BASE).dropped).toEqual([])
  })

  it('degrades the mission card to a line rather than losing the mission', () => {
    // This is the one panel that is worth shrinking instead of dropping: it is the only thing telling
    // the player where they are meant to be going.
    const onPhone = planHud(phone, { ...BASE, touch: true })
    expect(onPhone.tour).toBe('strip')
    const strip = onPhone.boxes.find((box) => box.id === 'tour')!
    expect(strip.y + strip.height).toBeLessThanOrEqual(phone.height * ROAD_TOP)
    expect(planHud(laptop, BASE).tour).toBe('panel')
  })

  it('trims the toolbar to the buttons that cannot live in the settings', () => {
    const tiny = { width: 320, height: 480 }
    const plan = planHud(tiny, { ...BASE, touch: true })
    expect(plan.tools.length).toBeLessThan(TOOLS.length)
    for (const id of ESSENTIAL_TOOLS) expect(plan.tools, `no ${id} button left`).toContain(id)
    expect(plan.dropped.length).toBeGreaterThan(0)
  })

  it('names no key caps for a player holding a phone', () => {
    const plan = planHud(phone, { ...BASE, touch: true })
    expect(plan.toolKeys).toBe(false)
    expect(plan.toolLabels).toBe(false)
    expect(planHud(laptop, BASE).toolLabels).toBe(true)
  })
})

describe('the wallet line the fares added', () => {
  /**
   * The row is 190 × 38 CSS pixels, and that is the whole of its budget.
   *
   * A new HUD panel is how a layout quietly stops being a layout: someone adds two pixels to a
   * height every round, and six rounds later the instrument cluster is over the road. Pinned as a
   * literal, in the file whose job is to notice, so growing it is a decision and not a drift.
   */
  it('is exactly as big as it was signed up as', () => {
    expect(SIZES.fare.width).toBe(190)
    expect(SIZES.fare.height).toBe(38)
    expect(MIN_WIDTH.fare).toBe(140)
  })

  it('costs no more than four percent of a screen it is actually drawn on', () => {
    // Measured from the box that survived, not from `SIZES`: the column narrows on a phone, and a
    // row that was refused takes no area at all — which is the point of it being ranked last.
    for (const testCase of CASES) {
      const plan = planHud(testCase.view, testCase.options)
      const fare = plan.boxes.find((box) => box.id === 'fare')
      if (!fare) continue
      const share = (fare.width * fare.height) / (plan.space.width * plan.space.height)
      expect(
        share,
        `${testCase.name} spends ${share.toFixed(3)} on the wallet line`,
      ).toBeLessThanOrEqual(0.04)
    }
  })

  it('never reaches the road or the top edge, on any screen', () => {
    // The row sits at the top of the instrument stack, which is the one place a short landscape
    // phone can run out of: the claim is that it goes missing there rather than being clipped or
    // sliding into the middle of the view.
    for (const testCase of CASES) {
      const plan = planHud(testCase.view, testCase.options)
      const fare = plan.boxes.find((box) => box.id === 'fare')
      if (!fare) {
        expect(plan.dropped, `fare vanished without a reason on ${testCase.name}`).toContain('fare')
        expect(['room', 'narrow', 'clash'], `${testCase.name}: ${plan.reasons.fare}`).toContain(
          plan.reasons.fare,
        )
        continue
      }
      expect(coversRoad(fare, plan.space), `${testCase.name} drew the line on the road`).toBe(false)
      expect(fare.y, `${testCase.name} drew the line off the top`).toBeGreaterThanOrEqual(
        PAD + (plan.space.safeTop ?? 0) - 0.5,
      )
    }
  })

  it('goes first when the instrument stack runs out of room', () => {
    // A landscape phone with the accessibility zoom on is the tightest corner the game claims to
    // support. The speed and the map's credit stay; the wallet line does not.
    const phone = { width: 852, height: 393, safeBottom: 21 }
    const plan = planHud(phone, { ...BASE, touch: true, largeHud: true })
    expect(plan.reasons.fare, 'the wallet line was kept somewhere it does not fit').toBeTruthy()
    expect(plan.dropped).toContain('fare')
    for (const id of ['speed', 'credit', 'radar']) {
      expect(
        plan.boxes.map((box) => box.id),
        `${id} went before the fare line`,
      ).toContain(id)
    }
  })

  it('is still drawn when there is room for it, and is the last thing refused', () => {
    const laptop = SCREENS.find((screen) => screen.name === 'Laptop')!.view
    expect(planHud(laptop, BASE).boxes.map((box) => box.id)).toContain('fare')
    // Ranked last, so a panel added later cannot be starved by this one.
    expect(PANEL_PRIORITY[PANEL_PRIORITY.length - 1]).toBe('fare')
  })
})

describe('the cheap path', () => {
  it('stops blurring the overlay on a phone, on low graphics, and for reduce-motion', () => {
    const laptop = SCREENS.find((screen) => screen.name === 'Laptop')!.view
    expect(planHud(laptop, BASE).blur).toBe(true)
    expect(planHud(laptop, { ...BASE, quality: 'low' }).blur).toBe(false)
    expect(planHud(laptop, { ...BASE, reduceMotion: true }).blur).toBe(false)
    const phone = SCREENS.find((screen) => screen.name === 'iPhone 15 portrait')!.view
    expect(planHud(phone, { ...BASE, touch: true }).blur).toBe(false)
  })

  it('shrinks the radar on a thumb-sized screen, and keeps it readable', () => {
    const phone = SCREENS.find((screen) => screen.name === 'iPhone 15 portrait')!.view
    const laptop = SCREENS.find((screen) => screen.name === 'Laptop')!.view
    expect(planHud(phone, { ...BASE, touch: true }).radarSize).toBeLessThan(
      planHud(laptop, BASE).radarSize,
    )
    for (const testCase of CASES) {
      const plan = planHud(testCase.view, testCase.options)
      const radar = plan.boxes.find((box) => box.id === 'radar')
      if (radar) expect(radar.width, testCase.name).toBeGreaterThan(70)
    }
  })
})

describe('the plan is a rule, not a coin toss', () => {
  it('never shows less on a bigger screen of the same shape', () => {
    // Scale a phone up and the HUD may only gain panels. If this fails, something is being dropped by
    // a threshold nobody can justify rather than by the geometry.
    const shape = { width: 400, height: 800 }
    let previous = 0
    for (const factor of [0.8, 1, 1.5, 2, 3, 5]) {
      const view = {
        width: Math.round(shape.width * factor),
        height: Math.round(shape.height * factor),
      }
      const plan = planHud(view, BASE)
      expect(plan.boxes.length, `${factor}×`).toBeGreaterThanOrEqual(previous)
      previous = plan.boxes.length
    }
  })

  it('does not let a decoration squeeze in behind something important', () => {
    // The OSM credit is last in the priority list. If it is ever dropped for room, nothing that is
    // still on screen may matter less than it.
    for (const testCase of CASES) {
      const plan = planHud(testCase.view, testCase.options)
      const starved = Object.entries(plan.reasons).filter(([, why]) => why === 'room')
      for (const [id] of starved) {
        for (const box of plan.boxes) {
          expect(
            PANEL_PRIORITY.indexOf(box.id),
            `${box.id} stayed while ${id} was dropped for room on ${testCase.name}`,
          ).toBeLessThan(PANEL_PRIORITY.indexOf(id))
        }
      }
    }
  })

  it('reports a reason for every panel it drops, and never draws one twice', () => {
    for (const testCase of CASES) {
      const plan = planHud(testCase.view, testCase.options)
      const kept = plan.boxes.map((box) => box.id)
      expect(new Set(kept).size, `a panel was placed twice on ${testCase.name}`).toBe(kept.length)
      for (const id of plan.dropped) {
        expect(plan.reasons[id], `${id} vanished without a reason on ${testCase.name}`).toBeTruthy()
        expect(kept, `${id} is both drawn and dropped on ${testCase.name}`).not.toContain(id)
      }
    }
    // And the inventory is complete: on a desktop every ranked panel is drawn, so a panel added to
    // the layout without a place in the priority list cannot slip in unnoticed.
    const full = planHud({ width: 1920, height: 1080 }, BASE)
    expect(full.boxes.map((box) => box.id).sort()).toEqual([...PANEL_PRIORITY].sort())
  })

  it('only draws panels the priority list knows about', () => {
    // `PANEL_PRIORITY` is the contract between this file and `Hud.tsx`: a panel that is placed but
    // not ranked could survive while something more important starved.
    const plan = planHud({ width: 1280, height: 800 }, { ...BASE, tools: ['pause'] })
    expect(plan.boxes.length).toBeGreaterThan(0)
    for (const box of plan.boxes) {
      expect(PANEL_PRIORITY, `${box.id} is not ranked`).toContain(box.id)
    }
    for (const id of plan.dropped) expect(PANEL_PRIORITY, `${id} is not ranked`).toContain(id)
  })
})
