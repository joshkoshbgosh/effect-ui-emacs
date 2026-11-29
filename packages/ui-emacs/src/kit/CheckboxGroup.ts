/**
 * Shared CheckboxGroup provider with multi-select values and select-all /
 * indeterminate support.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const CheckboxGroupProps = Schema.Struct({
  value: Schema.Array(Schema.String),
  allValues: Schema.optional(Schema.Array(Schema.String)),
  disabled: Schema.optional(Schema.Boolean)
})
export type CheckboxGroupProps = typeof CheckboxGroupProps.Type

export const CheckboxGroupEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.Array(Schema.String) }
})
export type CheckboxGroupEvents = typeof CheckboxGroupEvents.Type

const CheckboxGroupMessage = UiSchema.TaggedEnum({
  ToggledItem: { item: Schema.String },
  ToggledAll: {}
})

export const CheckboxGroup = Emacs.component({
  name: "CheckboxGroup",
  props: CheckboxGroupProps,
  model: Schema.Null,
  message: CheckboxGroupMessage,
  events: CheckboxGroupEvents,
  shares: {
    value: ({ props }) => ({
      checkedValues: props.value,
      disabled: props.disabled === true
    }),
    receives: ["ToggledItem", "ToggledAll"]
  }
}).make({
  init: () => null,
  update: {
    ToggledItem: ($, { item }) => {
      if ($.props.disabled === true) return $.model
      const cur = $.props.value
      const next = cur.includes(item)
        ? cur.filter((v) => v !== item)
        : [...cur, item]
      return $.emit(CheckboxGroupEvents.Changed({ value: next }))
    },
    ToggledAll: ($) => {
      if ($.props.disabled === true) return $.model
      const all = $.props.allValues ?? []
      const allChecked = all.length > 0 && all.every((v) => $.props.value.includes(v))
      return $.emit(CheckboxGroupEvents.Changed({ value: allChecked ? [] : [...all] }))
    }
  },
  parts: (p) => {
    const all = p.props.allValues ?? []
    const checkedCount = all.filter((v) => p.props.value.includes(v)).length
    const allChecked = all.length > 0 && checkedCount === all.length
    const indeterminate = checkedCount > 0 && checkedCount < all.length
    const disabled = p.props.disabled === true
    return {
      value: p.props.value,
      allChecked,
      indeterminate,
      disabled,
      root: p.part((b) => b.attr("data-disabled", disabled ? "" : undefined)),
      selectAll: p.part((b) =>
        b
          .prop("disabled", disabled)
          .on("press", CheckboxGroupMessage.ToggledAll(), { preventDefault: "always" })
          .on("key:SPC", CheckboxGroupMessage.ToggledAll(), { preventDefault: "always" })
      )
    }
  }
})

const CheckboxGroupItemMessage = UiSchema.TaggedEnum({
  Toggled: {}
})

export const CheckboxGroupItem = Emacs.component({
  name: "CheckboxGroupItem",
  props: Schema.Struct({
    value: Schema.String,
    disabled: Schema.optional(Schema.Boolean)
  }),
  model: Schema.Null,
  message: CheckboxGroupItemMessage,
  reads: { group: CheckboxGroup }
}).make({
  init: () => null,
  update: {
    Toggled: ($) =>
      $.props.disabled === true || $.reads.group.disabled
        ? $.model
        : $.send(CheckboxGroup, CheckboxGroupMessage.ToggledItem({ item: $.props.value }))
  },
  parts: (p) => {
    const checked = p.reads.group.checkedValues.includes(p.props.value)
    const disabled = p.props.disabled === true || p.reads.group.disabled
    return {
      checked,
      disabled,
      glyph: checked ? "[x]" : "[ ]",
      control: p.part((b) =>
        b
          .attrs({
            "data-checked": checked ? "" : undefined,
            "data-disabled": disabled ? "" : undefined
          })
          .prop("disabled", disabled)
          .on("press", CheckboxGroupItemMessage.Toggled(), { preventDefault: "always" })
          .on("key:SPC", CheckboxGroupItemMessage.Toggled(), { preventDefault: "always" })
      )
    }
  }
})
