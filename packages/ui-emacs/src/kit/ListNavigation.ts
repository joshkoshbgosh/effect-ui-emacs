/**
 * Pure Emacs-aware list navigation: moves an active index across a list of
 * items in response to standard Emacs chords (`n`/`p`, `C-n`/`C-p`,
 * `f`/`b`, `C-f`/`C-b`, `M-<`/`M->`) as well as arrow keys, `Home`, and `End`.
 *
 * @since 0.1.0
 */
import * as Schema from "effect/Schema"

export const Orientation = Schema.Literals(["vertical", "horizontal"])
export type Orientation = typeof Orientation.Type

export const Loop = Schema.Literals(["none", "wrap", "escape"])
export type Loop = typeof Loop.Type

export interface TargetOptions {
  /** Current active index, or `-1` when nothing is active. */
  readonly at: number
  /** Last valid index (`items.length - 1`), or `-1` for an empty list. */
  readonly last: number
  /** Axis the list runs along (`"vertical"` by default). */
  readonly orientation?: Orientation | undefined
  /** Behavior at list boundaries (`"wrap"` by default). */
  readonly loop?: Loop | undefined
}

/**
 * Returns `true` when an item is defined and not disabled.
 *
 * @since 0.1.0
 */
export const available = <
  A extends { readonly disabled?: boolean | undefined }
>(item: A | undefined): item is A =>
  item !== undefined && item.disabled !== true

/**
 * Moves an index by one step (`1` or `-1`) within `[0, last]`.
 *
 * @since 0.1.0
 */
export const step = (
  at: number,
  delta: 1 | -1,
  last: number,
  loop: Loop = "wrap"
): number => {
  if (last < 0) return -1
  if (at < 0) return delta > 0 ? 0 : last
  const next = at + delta
  if (next >= 0 && next <= last) return next
  if (loop === "wrap") return next < 0 ? last : 0
  if (loop === "escape") return -1
  return next < 0 ? 0 : last
}

const verticalNext = new Set(["n", "C-n", "<down>", "ArrowDown"])
const verticalPrev = new Set(["p", "C-p", "<up>", "ArrowUp"])
const horizontalNext = new Set(["f", "C-f", "<right>", "ArrowRight"])
const horizontalPrev = new Set(["b", "C-b", "<left>", "ArrowLeft"])
const firstKeys = new Set(["M-<", "<home>", "Home"])
const lastKeys = new Set(["M->", "<end>", "End"])

/**
 * Returns the chords recognized for `orientation` (useful for registering
 * `.keymap(...)` bindings on a list container).
 *
 * @since 0.1.0
 */
export const navigationChords = (
  orientation: Orientation = "vertical"
): ReadonlyArray<string> =>
  orientation === "vertical"
    ? ["n", "p", "C-n", "C-p", "<down>", "<up>", "M-<", "M->"]
    : ["f", "b", "C-f", "C-b", "<right>", "<left>", "M-<", "M->"]

/**
 * Computes the next index for an Emacs key description, or `undefined` if the
 * key is not a navigation key for `options.orientation`.
 *
 * @since 0.1.0
 */
export const target = (
  key: string,
  options: TargetOptions
): number | undefined => {
  const orientation = options.orientation ?? "vertical"
  const loop = options.loop ?? "wrap"
  const nextSet = orientation === "vertical" ? verticalNext : horizontalNext
  const prevSet = orientation === "vertical" ? verticalPrev : horizontalPrev

  if (nextSet.has(key)) return step(options.at, 1, options.last, loop)
  if (prevSet.has(key)) return step(options.at, -1, options.last, loop)
  if (firstKeys.has(key)) return options.last < 0 ? -1 : 0
  if (lastKeys.has(key)) return options.last
  return undefined
}
