/**
 * The HUD's CSS, checked from node.
 *
 * A stylesheet cannot be imported raw into a browser-side test — Vite hands back a processed module,
 * not the text — so the appearance rules are read off disk here. What is worth asserting is not that
 * the CSS looks right, but that the switches the layout offers have somewhere to land: `plan.blur`
 * turning into `hud--flat` is only a saving if a rule then stops paying for the blur.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(import.meta.dirname, '../src/ui/ui.css'), 'utf8')
const hud = readFileSync(join(import.meta.dirname, '../src/ui/Hud.tsx'), 'utf8')
const caps = readFileSync(join(import.meta.dirname, '../src/ui/Caps.tsx'), 'utf8')
const card = readFileSync(join(import.meta.dirname, '../src/ui/ControlsCard.tsx'), 'utf8')

describe('the cheap path has somewhere to land', () => {
  it('turns every blurred HUD panel off, not just most of them', () => {
    const ui = readFileSync(join(import.meta.dirname, '../src/ui/UI.tsx'), 'utf8')
    expect(ui).toContain('ui--flat')
    // Walk the sheet for rules that blur, and ask that each one is also covered by the flat override.
    // A panel left out is a panel still costing frames on the phone that asked not to pay for it.
    const blurred = new Set<string>()
    for (const match of css.matchAll(/^([^\n{]+)\s*\{([^}]*)\}/gm)) {
      if (!/backdrop-filter:\s*blur/.test(match[2])) continue
      for (const selector of match[1].split(',')) {
        const name = /\.([a-z][a-z0-9_-]*)\s*$/.exec(selector.trim())?.[1]
        if (name) blurred.add(name)
      }
    }
    expect(blurred.size).toBeGreaterThan(4)
    const flat = new Set(
      [...css.matchAll(/\.ui--flat (\.[a-z0-9_-]+)/g)].map((match) => match[1].slice(1)),
    )
    // Dialogs are allowed to keep their blur — they are not drawn over a moving canvas. Everything in
    // the HUD proper has to be listed.
    // A dialog is allowed to keep its blur: it is not drawn over a scene the player is steering by.
    const dialogs = new Set(['overlay'])
    for (const name of blurred) {
      if (dialogs.has(name)) continue
      expect(flat.has(name), `.${name} blurs and nothing switches it off`).toBe(true)
    }
    expect(flat.size).toBeGreaterThanOrEqual(6)
    const block = css.slice(css.indexOf('.ui--flat .tool'))
    expect(block).toMatch(/backdrop-filter:\s*none/)
    // And the fallback has to be readable without the blur: an opaque plate, not a ghost.
    expect(block).toMatch(/background:\s*rgba\(10, 11, 14/)
  })
})

describe('the chrome this round added is actually styled', () => {
  it('styles every class the new components print', () => {
    const markup = caps + card + hud
    const classes = new Set<string>()
    for (const match of markup.matchAll(
      /className=\{?["'`](?:[^"'`]*?\b((?:cap|tool|cluster|city-tour|controls-card|panel|atlas)[a-z_-]*)\b)\b/g,
    )) {
      classes.add(match[1])
    }
    expect(classes.size).toBeGreaterThan(8)
    for (const name of classes) {
      expect(css, `.${name} is printed by the HUD but has no rule`).toContain(`.${name}`)
    }
  })

  it('styles the wallet line and the pin overlay it draws', () => {
    // The row the fares added, and the route the map click added: both are drawn by components whose
    // class names this file can see, so an unstyled panel is caught here rather than in a screenshot.
    for (const name of [
      'cluster__fare',
      'cluster__wallet',
      'cluster__next',
      'atlas__gps',
      'atlas__gps-chip',
      'atlas__hint',
      'atlas--clickable',
    ]) {
      expect(css, `.${name} has no rule`).toContain(`.${name}`)
    }
    // And the row keeps its promises about size: two lines, cut off rather than wrapped.
    expect(css.slice(css.indexOf('.cluster__fare'), css.indexOf('.vehicle-name'))).toMatch(
      /\.cluster__next\s*\{[^}]*text-overflow:\s*ellipsis/,
    )
  })

  it('draws a gear and a rev strip, which is the whole promise of the cluster', () => {
    expect(css).toMatch(/\.cluster__gear\s*\{/)
    expect(css).toMatch(/\.cluster__speed::after/)
    expect(css).toMatch(/--revs/)
  })
})
