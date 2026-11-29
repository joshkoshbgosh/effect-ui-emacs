/**
 * Pure Emacs key-chord matching and shortcut tables for `EmacsSubscription`.
 *
 * Uses Emacs `key-description` notation (e.g. `"g"`, `"RET"`, `"TAB"`,
 * `"C-c r"`, `"M-x"`, `"S-TAB"`).
 *
 * @since 0.1.0
 */
import type * as Emacs from "./Emacs.ts"

/**
 * A single entry in an Emacs shortcut table.
 *
 * @since 0.1.0
 */
export interface Shortcut<Msg> {
  /** Emacs key description chord (e.g. `"g"`, `"C-c r"`, `"M-n"`). */
  readonly key: string
  /** Message (or builder) emitted when the chord matches. */
  readonly message: Msg | ((payload: Emacs.KeyPayload) => Msg | undefined)
  /** Optional guard predicate. */
  readonly when?: ((payload: Emacs.KeyPayload) => boolean) | undefined
}

/**
 * Normalizes an Emacs key-chord string (collapsing extra whitespace).
 *
 * @since 0.1.0
 */
export const normalizeChord = (chord: string): string =>
  chord.trim().replace(/\s+/g, " ")

/**
 * Builds a pure handler matching an Emacs shortcut table against a `KeyPayload`.
 *
 * @since 0.1.0
 */
export const shortcuts = <
  const Rows extends ReadonlyArray<Shortcut<any>>
>(
  table: Rows
): ((
  payload: Emacs.KeyPayload
) =>
  | (Rows[number]["message"] extends (...args: any) => infer R
    ? Exclude<R, undefined>
    : Rows[number]["message"])
  | undefined) => {
  const byChord = new Map<string, Array<Shortcut<any>>>()
  for (const row of table) {
    const key = normalizeChord(row.key)
    let list = byChord.get(key)
    if (list === undefined) {
      list = []
      byChord.set(key, list)
    }
    list.push(row)
  }

  return (payload) => {
    const matches = byChord.get(normalizeChord(payload.key))
    if (matches === undefined) return undefined
    for (const row of matches) {
      if (row.when !== undefined && !row.when(payload)) continue
      const result = typeof row.message === "function"
        ? (row.message as (p: Emacs.KeyPayload) => any)(payload)
        : row.message
      if (result !== undefined) return result
    }
    return undefined
  }
}

/**
 * Extracts the unique normalized chord strings claimed by a shortcut table
 * (forwarded to Elisp in `sub.spec.chords` for synchronous claiming).
 *
 * @since 0.1.0
 */
export const chordsOf = (
  table: ReadonlyArray<Shortcut<any>>
): ReadonlyArray<string> => {
  const seen = new Set<string>()
  for (const row of table) {
    seen.add(normalizeChord(row.key))
  }
  return Array.from(seen)
}
