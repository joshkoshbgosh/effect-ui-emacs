/**
 * Dismissal key chords and helpers for Emacs overlays, popovers, dialogs, and menus.
 *
 * Recognizes Emacs `C-g`, `ESC`, and optionally `q` as dismissal triggers.
 *
 * @since 0.1.0
 */
import * as Schema from "effect/Schema"

export const DismissReason = Schema.Literals([
  "escape",
  "quit",
  "outside",
  "action"
])
export type DismissReason = typeof DismissReason.Type

/**
 * Default Emacs chords that dismiss transient surfaces.
 *
 * @since 0.1.0
 */
export const dismissChords = (options?: {
  readonly includeQuitKey?: boolean | undefined
}): ReadonlyArray<string> =>
  options?.includeQuitKey === false ? ["C-g", "<escape>"] : ["C-g", "<escape>", "q"]

/**
 * Maps a key description to a `DismissReason`, or `undefined` if not a dismiss key.
 *
 * @since 0.1.0
 */
export const reasonForKey = (
  key: string,
  options?: { readonly includeQuitKey?: boolean | undefined }
): DismissReason | undefined => {
  if (key === "C-g" || key === "<escape>" || key === "ESC") return "escape"
  if (options?.includeQuitKey !== false && key === "q") return "quit"
  return undefined
}
