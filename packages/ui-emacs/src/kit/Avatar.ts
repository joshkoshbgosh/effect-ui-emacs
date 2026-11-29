/**
 * Emacs-native Avatar view helper (initials / badge / glyph fallback).
 *
 * @since 0.1.0
 */
import type * as Emacs from "../Emacs.ts"

/**
 * Derives up to two uppercase initials from a display name.
 *
 * @since 0.1.0
 */
export const initialsOf = (name: string): string => {
  const words = name.trim().split(/\s+/).filter((w) => w.length > 0)
  if (words.length === 0) return "?"
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return `${words[0]![0]!}${words[words.length - 1]![0]!}`.toUpperCase()
}

export const Avatar = <Msg>(
  h: Emacs.H<Msg>,
  options: {
    readonly name: string
    readonly fallback?: string | undefined
    readonly face?: Emacs.FaceSpec | undefined
  }
) =>
  h.badge
    .attr("data-avatar", options.name)
    .face(options.face ?? { inherit: "bold", box: { lineWidth: -1 } })
    .helpEcho(options.name)
    .children(` ${options.fallback ?? initialsOf(options.name)} `)
