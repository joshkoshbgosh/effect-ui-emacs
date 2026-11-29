/**
 * Emacs-native Progress bar view helper (`[████████░░░░] 67%`).
 *
 * @since 0.1.0
 */
import type * as Emacs from "../Emacs.ts"

export const formatBar = (
  ratio: number | null,
  width = 20,
  filledChar = "█",
  emptyChar = "░"
): string => {
  if (ratio === null) {
    return `[${"▒".repeat(Math.max(1, width))}]`
  }
  const clamped = Math.max(0, Math.min(1, ratio))
  const filled = Math.round(clamped * width)
  return `[${filledChar.repeat(filled)}${emptyChar.repeat(Math.max(0, width - filled))}]`
}

export const Progress = <Msg>(
  h: Emacs.H<Msg>,
  options: {
    readonly value: number | null
    readonly min?: number | undefined
    readonly max?: number | undefined
    readonly width?: number | undefined
    readonly label?: string | undefined
    readonly showPercent?: boolean | undefined
    readonly face?: Emacs.FaceSpec | undefined
  }
) => {
  const min = options.min ?? 0
  const max = options.max ?? 100
  const width = options.width ?? 20
  const ratio = options.value === null || max <= min
    ? null
    : Math.max(0, Math.min(1, (options.value - min) / (max - min)))
  const pct = ratio === null ? "…" : `${Math.round(ratio * 100)}%`

  return h.span
    .attr("data-status", ratio === null ? "indeterminate" : ratio >= 1 ? "complete" : "progressing")
    .face(options.face ?? (ratio === 1 ? "success" : "default"))
    .children(
      options.label !== undefined ? `${options.label} ` : "",
      formatBar(ratio, width),
      options.showPercent !== false ? ` ${pct}` : ""
    )
}
