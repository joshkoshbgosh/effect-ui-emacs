/**
 * Emacs-native Separator view helper for `@effect/ui-emacs/kit`.
 *
 * @since 0.1.0
 */
import type * as Emacs from "../Emacs.ts"

export const Separator = <Msg>(
  h: Emacs.H<Msg>,
  options?: {
    readonly orientation?: "horizontal" | "vertical" | undefined
    readonly char?: string | undefined
    readonly face?: Emacs.FaceSpec | undefined
  }
) => {
  const orientation = options?.orientation ?? "horizontal"
  if (orientation === "vertical") {
    return h.span
      .attr("data-orientation", "vertical")
      .face(options?.face ?? "shadow")
      .children(options?.char ?? "│")
  }
  let el = h.separator
    .attr("data-orientation", "horizontal")
    .face(options?.face ?? "shadow")
  if (options?.char !== undefined) {
    el = el.char(options.char)
  }
  return el
}
