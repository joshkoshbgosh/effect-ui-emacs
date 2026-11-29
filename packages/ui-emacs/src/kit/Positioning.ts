/**
 * Pure anchor-relative positioning math for Emacs child frames, popovers,
 * tooltips, and floating menus.
 *
 * Computes `(x, y)` coordinates from a measured `NodeRect` (or pixel/cell rect)
 * and clamps within the containing frame/window bounds with automatic side flipping.
 *
 * @since 0.1.0
 */
import * as Schema from "effect/Schema"

export const Side = Schema.Literals(["top", "bottom", "left", "right"])
export type Side = typeof Side.Type

export const Align = Schema.Literals(["start", "center", "end"])
export type Align = typeof Align.Type

export interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface PositionOptions {
  readonly anchor: Box
  readonly floating: { readonly width: number; readonly height: number }
  readonly viewport: { readonly width: number; readonly height: number }
  readonly side?: Side | undefined
  readonly align?: Align | undefined
  readonly sideOffset?: number | undefined
  readonly alignOffset?: number | undefined
  readonly padding?: number | undefined
  readonly flip?: boolean | undefined
}

export interface ComputedPosition {
  readonly x: number
  readonly y: number
  readonly side: Side
  readonly align: Align
}

const oppositeSide = (side: Side): Side => {
  switch (side) {
    case "top": return "bottom"
    case "bottom": return "top"
    case "left": return "right"
    case "right": return "left"
  }
}

const clamp = (value: number, min: number, max: number): number =>
  max < min ? min : Math.max(min, Math.min(max, value))

const place = (
  anchor: Box,
  floating: { readonly width: number; readonly height: number },
  side: Side,
  align: Align,
  sideOffset: number,
  alignOffset: number
): { readonly x: number; readonly y: number } => {
  const alignHoriz = (): number => {
    switch (align) {
      case "start": return anchor.x + alignOffset
      case "center": return anchor.x + (anchor.width - floating.width) / 2 + alignOffset
      case "end": return anchor.x + anchor.width - floating.width + alignOffset
    }
  }
  const alignVert = (): number => {
    switch (align) {
      case "start": return anchor.y + alignOffset
      case "center": return anchor.y + (anchor.height - floating.height) / 2 + alignOffset
      case "end": return anchor.y + anchor.height - floating.height + alignOffset
    }
  }

  switch (side) {
    case "bottom":
      return { x: alignHoriz(), y: anchor.y + anchor.height + sideOffset }
    case "top":
      return { x: alignHoriz(), y: anchor.y - floating.height - sideOffset }
    case "right":
      return { x: anchor.x + anchor.width + sideOffset, y: alignVert() }
    case "left":
      return { x: anchor.x - floating.width - sideOffset, y: alignVert() }
  }
}

/**
 * Computes the clamped `(x, y)` coordinates and resolved `side`/`align` for a
 * floating surface relative to `anchor`.
 *
 * @since 0.1.0
 */
export const compute = (options: PositionOptions): ComputedPosition => {
  let side: Side = options.side ?? "bottom"
  const align: Align = options.align ?? "start"
  const sideOffset = options.sideOffset ?? 0
  const alignOffset = options.alignOffset ?? 0
  const padding = options.padding ?? 0
  const flip = options.flip !== false

  let coords = place(options.anchor, options.floating, side, align, sideOffset, alignOffset)

  if (flip) {
    const overflows =
      (side === "bottom" && coords.y + options.floating.height > options.viewport.height - padding) ||
      (side === "top" && coords.y < padding) ||
      (side === "right" && coords.x + options.floating.width > options.viewport.width - padding) ||
      (side === "left" && coords.x < padding)
    if (overflows) {
      const flipped = oppositeSide(side)
      const alt = place(options.anchor, options.floating, flipped, align, sideOffset, alignOffset)
      side = flipped
      coords = alt
    }
  }

  return {
    x: Math.round(clamp(coords.x, padding, options.viewport.width - options.floating.width - padding)),
    y: Math.round(clamp(coords.y, padding, options.viewport.height - options.floating.height - padding)),
    side,
    align
  }
}
