/**
 * Emacs-native Meter gauge view helper with `low` / `high` / `optimum` face states.
 *
 * @since 0.1.0
 */
import type * as Emacs from "../Emacs.ts"
import { formatBar } from "./Progress.ts"

export type MeterLevel = "optimum" | "suboptimum" | "critical"

export const classifyMeter = (options: {
  readonly value: number
  readonly min?: number | undefined
  readonly max?: number | undefined
  readonly low?: number | undefined
  readonly high?: number | undefined
  readonly optimum?: number | undefined
}): MeterLevel => {
  const min = options.min ?? 0
  const max = options.max ?? 100
  const low = options.low ?? min
  const high = options.high ?? max
  const optimum = options.optimum ?? (min + max) / 2
  const v = Math.max(min, Math.min(max, options.value))

  const region = (x: number): -1 | 0 | 1 => (x < low ? -1 : x > high ? 1 : 0)
  const vReg = region(v)
  const optReg = region(optimum)
  if (vReg === optReg) return "optimum"
  if (Math.abs(vReg - optReg) === 1) return "suboptimum"
  return "critical"
}

export const Meter = <Msg>(
  h: Emacs.H<Msg>,
  options: {
    readonly value: number
    readonly min?: number | undefined
    readonly max?: number | undefined
    readonly low?: number | undefined
    readonly high?: number | undefined
    readonly optimum?: number | undefined
    readonly width?: number | undefined
    readonly label?: string | undefined
  }
) => {
  const min = options.min ?? 0
  const max = options.max ?? 100
  const width = options.width ?? 16
  const ratio = max <= min ? 0 : Math.max(0, Math.min(1, (options.value - min) / (max - min)))
  const level = classifyMeter(options)
  const face = level === "optimum" ? "success" : level === "suboptimum" ? "warning" : "error"

  return h.span
    .attr("data-level", level)
    .face(face)
    .children(
      options.label !== undefined ? `${options.label} ` : "",
      formatBar(ratio, width, "▓", "░"),
      ` ${options.value}/${max}`
    )
}
