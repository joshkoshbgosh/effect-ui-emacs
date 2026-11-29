/**
 * Headless Toolbar container with `ListNavigation` active-item tracking.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as ListNavigation from "./ListNavigation.ts"

export const ToolbarProps = Schema.Struct({
  count: Schema.Number,
  orientation: Schema.optional(ListNavigation.Orientation),
  disabled: Schema.optional(Schema.Boolean)
})
export type ToolbarProps = typeof ToolbarProps.Type

const ToolbarMessage = UiSchema.TaggedEnum({
  NavigatedKey: { key: Schema.String },
  FocusedIndex: { index: Schema.Number }
})

export const Toolbar = Emacs.component({
  name: "Toolbar",
  props: ToolbarProps,
  model: Schema.Struct({ activeIndex: Schema.Number }),
  message: ToolbarMessage
}).make({
  init: () => ({ activeIndex: 0 }),
  update: {
    NavigatedKey: ($, { key }) => {
      if ($.props.disabled === true) return $.model
      const next = ListNavigation.target(key, {
        at: $.model.activeIndex,
        last: $.props.count - 1,
        orientation: $.props.orientation ?? "horizontal",
        loop: "wrap"
      })
      return next === undefined || next < 0 ? $.model : $.evolve({ activeIndex: next })
    },
    FocusedIndex: ($, { index }) => $.evolve({ activeIndex: index })
  },
  parts: (p, model) => {
    const orientation = p.props.orientation ?? "horizontal"
    const disabled = p.props.disabled === true
    return {
      activeIndex: model.activeIndex,
      disabled,
      root: p.part((b) => {
        let next = b.attr("data-orientation", orientation)
        for (const chord of ListNavigation.navigationChords(orientation)) {
          next = next.on(
            `key:${chord}`,
            ToolbarMessage.NavigatedKey({ key: chord }),
            { preventDefault: "always" }
          )
        }
        return next
      }),
      item: (index: number) =>
        p.part((b) =>
          b
            .attr("data-active", model.activeIndex === index ? "" : undefined)
            .on("pointEnter", ToolbarMessage.FocusedIndex({ index }))
        )
    }
  }
})
