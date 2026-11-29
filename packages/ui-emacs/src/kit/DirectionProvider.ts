/**
 * Reading-direction provider (`"ltr"` | `"rtl"`) for `@effect/ui-emacs/kit`.
 *
 * @since 0.1.0
 */
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const Direction = Schema.Literals(["ltr", "rtl"])
export type Direction = typeof Direction.Type

export const DirectionProviderProps = Schema.Struct({
  direction: Direction
})
export type DirectionProviderProps = typeof DirectionProviderProps.Type

/**
 * Shares the reading direction with descendants via `reads: { dir: DirectionProvider }`.
 *
 * @since 0.1.0
 */
export const DirectionProvider = Emacs.component({
  name: "DirectionProvider",
  props: DirectionProviderProps,
  model: Schema.Null,
  message: Schema.Never,
  shares: {
    value: ({ props }) => ({ direction: props.direction, rtl: props.direction === "rtl" }),
    receives: []
  }
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({
    direction: p.props.direction,
    rtl: p.props.direction === "rtl",
    root: p.part((b) => b.attr("data-dir", p.props.direction))
  })
})
