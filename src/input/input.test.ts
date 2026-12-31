import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FLOOR_KEYS, HELD_KEYS, TAP_KEYS, type TapAction } from '../config/controls'
import { attachKeyboard, input } from './input'

/** The parts of the input object that do not need a browser: the touch setters. */
describe('input', () => {
  afterEach(() => {
    input.setEnabled(false)
  })

  it('reads nothing until gameplay input is switched on', () => {
    input.setTouchMove(1, 1)
    expect(input.move()).toEqual({ x: 0, y: 0 })
    expect(input.drive()).toEqual({ steer: 0, throttle: 0 })
    input.setTouchButton('jump', true)
    expect(input.jumpHeld()).toBe(false)
    expect(input.consumeJump()).toBe(false)
  })

  it('keeps walking speed the same in every direction', () => {
    input.setEnabled(true)
    input.setTouchMove(0.6, 0.8)
    const { x, y } = input.move()
    expect(Math.hypot(x, y)).toBeCloseTo(1)
  })

  it('gives driving both pedals and steering at once from a thumb stick', () => {
    input.setEnabled(true)
    // Straight up: full throttle, no steering.
    input.setTouchMove(0, 1)
    expect(input.drive()).toEqual({ steer: 0, throttle: 1 })
    // Hard into the top-right corner of the stick's circle: both flat out.
    input.setTouchMove(Math.SQRT1_2, Math.SQRT1_2)
    const corner = input.drive()
    expect(corner.steer).toBeCloseTo(1)
    expect(corner.throttle).toBeCloseTo(1)
    // Half way out, still half of each.
    input.setTouchMove(-0.5, 0)
    expect(input.drive()).toEqual({ steer: -0.5, throttle: 0 })
    // Pulled back and a little left: braking, with a touch of steering.
    input.setTouchMove(-0.2, -0.9)
    const back = input.drive()
    expect(back.throttle).toBeLessThan(-0.9)
    expect(back.steer).toBeLessThan(0)
    expect(back.steer).toBeGreaterThan(-0.3)
  })

  it('queues one jump per press and forgets it when input is switched off', () => {
    input.setEnabled(true)
    input.setTouchButton('jump', true)
    expect(input.jumpHeld()).toBe(true)
    expect(input.consumeJump()).toBe(true)
    expect(input.consumeJump()).toBe(false)
    input.setTouchButton('jump', false)
    input.setTouchButton('jump', true)
    input.setEnabled(false)
    input.setEnabled(true)
    expect(input.consumeJump()).toBe(false)
    expect(input.jumpHeld()).toBe(false)
  })
  /**
   * The keys themselves.
   *
   * `attachKeyboard` listens on `window`, which a node test does not have, so a hand-rolled
   * event bus stands in for it. That is worth the stub: it is the only way to check that a
   * physical key press really reaches the game, rather than that some table says it should.
   */
  describe('keyboard', () => {
    const keydown = new Set<(event: FakeKeyEvent) => void>()
    const bus = {
      addEventListener: (type: string, listener: (event: never) => void) => {
        if (type === 'keydown') keydown.add(listener as never as (event: FakeKeyEvent) => void)
      },
      removeEventListener: (type: string, listener: (event: never) => void) => {
        if (type === 'keydown') keydown.delete(listener as never as (event: FakeKeyEvent) => void)
      },
    }
    interface FakeKeyEvent {
      code: string
      repeat: boolean
      ctrlKey: boolean
      metaKey: boolean
      altKey: boolean
      target: unknown
      preventDefault: () => void
    }

    /** Run one keydown through the handler the game installs. */
    function press(code: string, options: { repeat?: boolean } = {}): void {
      pressInto({}, code, options)
    }

    function pressInto(target: unknown, code: string, options: { repeat?: boolean } = {}): void {
      const event: FakeKeyEvent = {
        code,
        repeat: options.repeat ?? false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        target,
        preventDefault: () => {},
      }
      for (const listener of keydown) listener(event)
    }

    let taps: TapAction[] = []
    let offTap = () => {}
    let detach = () => {}

    beforeEach(() => {
      vi.stubGlobal('window', bus)
      vi.stubGlobal('document', bus)
      vi.stubGlobal('HTMLElement', class {})
      detach = attachKeyboard()
      offTap = input.onTap((action) => taps.push(action))
      input.setEnabled(true)
      taps = []
    })

    afterEach(() => {
      offTap()
      detach()
      input.reset()
      input.setEnabled(false)
      vi.unstubAllGlobals()
    })

    it('asks for the lift on E, and leaves F to the vehicles', () => {
      press('KeyE')
      expect(taps).toEqual(['lift'])
      press('KeyF')
      expect(taps).toEqual(['lift', 'enterVehicle'])
      // Key repeat must not fire either one a second time while a key is held.
      press('KeyE', { repeat: true })
      press('KeyF', { repeat: true })
      expect(taps).toHaveLength(2)
    })

    it('binds E to the lift and to nothing else', () => {
      // The two keys have to stay independent: F was the vehicle key first, and E took the
      // lift only because it was free. A key in two tables would be read twice, and an action
      // on two keys would make one of them unreachable.
      expect(TAP_KEYS.KeyE).toBe('lift')
      expect(TAP_KEYS.KeyF).toBe('enterVehicle')
      expect(Object.keys(TAP_KEYS).filter((code) => TAP_KEYS[code] === 'lift')).toEqual(['KeyE'])
      expect(HELD_KEYS.KeyE).toBeUndefined()
      expect(HELD_KEYS.KeyF).toBeUndefined()
      // Page Up and Page Down are floor buttons and nothing else, held or tapped.
      for (const code of Object.keys(FLOOR_KEYS)) {
        expect(HELD_KEYS[code], `${code} is also a held action`).toBeUndefined()
        expect(TAP_KEYS[code], `${code} is also an action`).toBeUndefined()
      }
    })

    it('takes one floor per Page Up and Page Down press', () => {
      press('PageUp')
      expect(input.liftFloor()).toBe(1)
      // Consumed: the next frame sees nothing until another press.
      expect(input.liftFloor()).toBe(0)
      press('PageDown')
      expect(input.liftFloor()).toBe(-1)
      press('PageUp', { repeat: true })
      expect(input.liftFloor()).toBe(0)
    })

    it('leaves Page Up and Page Down to a text field', () => {
      // The teleport search box is the one place in the game that takes the keyboard, and the
      // keys that scroll a result list must stay scrolling it. This is why the floor keys live
      // behind the same typing guard as every other key rather than in their own listener.
      class Input extends (globalThis as unknown as { HTMLElement: new () => object }).HTMLElement {
        tagName = 'INPUT'
        isContentEditable = false
      }
      pressInto(new Input(), 'PageUp')
      expect(input.liftFloor()).toBe(0)
    })

    it('holds a floor nudge for the lift that is carrying somebody', () => {
      // Pressing Page Up on the street is not wasted: whoever is riding takes it on their own
      // frame. Nobody rides, so the nudge simply goes unread — and is cleared by a reset, so it
      // cannot be banked up and taken several floors at once on the next visit.
      press('PageUp')
      input.reset()
      expect(input.liftFloor()).toBe(0)
    })
  })
})
