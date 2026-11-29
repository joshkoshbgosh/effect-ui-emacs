/**
 * Shared ToggleGroup provider managing single or multiple pressed toggles.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const ToggleGroupProps = Schema.Struct({
  value: Schema.Array(Schema.String),
  multiple: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean)
})
export type ToggleGroupProps = typeof ToggleGroupProps.Type

export const ToggleGroupEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.Array(Schema.String) }
})
export type ToggleGroupEvents = typeof ToggleGroupEvents.Type

const ToggleGroupMessage = UiSchema.TaggedEnum({
  ToggledItem: { item: Schema.String }
})

export const ToggleGroup = Emacs.component({
  name: "ToggleGroup",
  props: ToggleGroupProps,
  model: Schema.Null,
  message: ToggleGroupMessage,
  events: ToggleGroupEvents,
  shares: {
    value: ({ props }) => ({
      pressedValues: props.value,
      disabled: props.disabled === true
    }),
    receives: ["ToggledItem"]
  }
}).make({
  init: () => null,
  update: {
    ToggledItem: ($, { item }) => {
      if ($.props.disabled === true) return $.model
      const current = $.props.value
      const has = current.includes(item)
      const multiple = $.props.multiple === true
      const next = has
        ? current.filter((v) => v !== item)
        : multiple
        ? [...current, item]
        : [item]
      return $.emit(ToggleGroupEvents.Changed({ value: next }))
    }
  },
  parts: (p) => ({
    value: p.props.value,
    disabled: p.props.disabled === true,
    root: p.part((b) => b.attr("data-disabled", p.props.disabled === true ? "" : undefined))
  })
})

const ToggleGroupItemMessage = UiSchema.TaggedEnum({
  Pressed: {}
})

export const ToggleGroupItem = Emacs.component({
  name: "ToggleGroupItem",
  props: Schema.Struct({
    value: Schema.String,
    disabled: Schema.optional(Schema.Boolean)
  }),
  model: Schema.Null,
  message: ToggleGroupItemMessage,
  reads: { group: ToggleGroup }
}).make({
  init: () => null,
  update: {
    Pressed: ($) =>
      $.props.disabled === true || $.reads.group.disabled
        ? $.model
        : $.send(ToggleGroup, ToggleGroupMessage.ToggledItem({ item: $.props.value }))
  },
  parts: (p) => {
    const pressed = p.reads.group.pressedValues.includes(p.props.value)
    const disabled = p.props.disabled === true || p.reads.group.disabled
    return {
      pressed,
      disabled,
      button: p.part((b) =>
        b
          .attrs({
            "data-pressed": pressed ? "" : undefined,
            "data-disabled": disabled ? "" : undefined
          })
          .prop("disabled", disabled)
          .on("press", ToggleGroupItemMessage.Pressed(), { preventDefault: "always" })
          .on("key:SPC", ToggleGroupItemMessage.Pressed(), { preventDefault: "always" })
      )
    }
  }
})
