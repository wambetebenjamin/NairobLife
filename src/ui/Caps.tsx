/**
 * One control, drawn the way the player would find it.
 *
 * The HUD has to print controls in four places — the toolbar caps, the offer above the cluster, the
 * mission card, the controls card — and a device that changes shape in each of them reads as a bug.
 * So there is one component, and it takes the `Prompt` that `ui/prompts.ts` derived from the binding
 * tables rather than a string someone remembered.
 */
import type { Prompt } from '../input/prompts'
import type { StringKey } from '../config/strings'

export function Cap({ prompt, word }: { prompt: Prompt | null; word: (key: StringKey) => string }) {
  if (!prompt) return <span className="cap cap--none">—</span>
  if (prompt.kind === 'prose') return <span className="cap cap--prose">{prompt.glyph}</span>
  const text = prompt.labelKey ? word(prompt.labelKey) : prompt.glyph
  const modifier =
    prompt.kind === 'key' ? 'cap--key' : prompt.kind === 'pad' ? 'cap--pad' : 'cap--button'
  // A key is a key on the keyboard, and the browser's own <kbd> says so to a screen reader.
  return prompt.kind === 'key' ? (
    <kbd className={`cap ${modifier}`}>{text}</kbd>
  ) : (
    <span className={`cap ${modifier}`}>{text}</span>
  )
}

/** Several ways to do the same thing, which is most rows on the controls card. */
export function Caps({ prompts, word }: { prompts: Prompt[]; word: (key: StringKey) => string }) {
  if (!prompts.length) return <span className="cap cap--none">—</span>
  return (
    <>
      {prompts.map((prompt, index) => (
        <span className="cap-pair" key={`${prompt.kind}:${prompt.glyph}:${index}`}>
          {index > 0 && <span aria-hidden="true">/</span>}
          <Cap prompt={prompt} word={word} />
        </span>
      ))}
    </>
  )
}
