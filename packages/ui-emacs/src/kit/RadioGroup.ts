/**
 * Headless RadioGroup & Radio primitives (`(●)` / `( )`) with Emacs
 * `ListNavigation` (`n`/`p`, `C-n`/`C-p`, arrows).
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as ListNavigation from "./ListNavigation.ts"

export const RadioGroupProps = Schema.Struct({
  value: Schema.NullOr(Schema.String),
  values: Schema.optional(Schema.Array(Schema.String)),
  orientation: Schema.optional(ListNavigation.Orientation),
  disabled: Schema.optional(Schema.Boolean)
})
export type RadioGroupProps = typeof RadioGroupProps.Type

export const RadioGroupEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})
export type RadioGroupEvents = typeof RadioGroupEvents.Type

const RadioGroupMessage = UiSchema.TaggedEnum({
  Selected: { value: Schema.String },
  NavigatedKey: { key: Schema.String }
})

export const RadioGroup = Emacs.component({
  name: "RadioGroup",
  props: RadioGroupProps,
  model: Schema.Null,
  message: RadioGroupMessage,
  events: RadioGroupEvents,
  shares: {
    value: ({ props }) => ({
      selectedValue: props.value,
      disabled: props.disabled === true
    }),
    receives: ["Selected"]
  }
}).make({
  init: () => null,
  update: {
    Selected: ($, { value }) =>
      $.props.disabled === true || value === $.props.value
        ? $.model
        : $.emit(RadioGroupEvents.Changed({ value })),
    NavigatedKey: ($, { key }) => {
      if ($.props.disabled === true) return $.model
      const list = $.props.values
      if (list === undefined || list.length === 0) return $.model
      const at = $.props.value === null ? -1 : list.indexOf($.props.value)
      const next = ListNavigation.target(key, {
        at,
        last: list.length - 1,
        orientation: $.props.orientation ?? "vertical",
        loop: "wrap"
      })
      if (next === undefined || next < 0) return $.model
      const nextVal = list[next]
      return nextVal === undefined || nextVal === $.props.value
        ? $.model
        : $.emit(RadioGroupEvents.Changed({ value: nextVal }))
    }
  },
  parts: (p) => {
    const orientation = p.props.orientation ?? "vertical"
    const disabled = p.props.disabled === true
    return {
      value: p.props.value,
      disabled,
      root: p.part((b) => {
        let next = b.attr("data-orientation", orientation)
        for (const chord of ListNavigation.navigationChords(orientation)) {
          next = next.on(
            `key:${chord}`,
            RadioGroupMessage.NavigatedKey({ key: chord }),
            { preventDefault: "always" }
          )
        }
        return next
      })
    }
  }
})

const RadioMessage = UiSchema.TaggedEnum({
  Pressed: {}
})

export const Radio = Emacs.component({
  name: "Radio",
  props: Schema.Struct({
    value: Schema.String,
    disabled: Schema.optional(Schema.Boolean)
  }),
  model: Schema.Null,
  message: RadioMessage,
  reads: { group: RadioGroup }
}).make({
  init: () => null,
  update: {
    Pressed: ($) =>
      $.props.disabled === true || $.reads.group.disabled
        ? $.model
        : $.send(RadioGroup, RadioGroupMessage.Selected({ value: $.props.value }))
  },
  parts: (p) => {
    const checked = p.reads.group.selectedValue === p.props.value
    const disabled = p.props.disabled === true || p.reads.group.disabled
    return {
      checked,
      disabled,
      glyph: checked ? "(●)" : "( )",
      control: p.part((b) =>
        b
          .attrs({
            "data-checked": checked ? "" : undefined,
            "data-disabled": disabled ? "" : undefined
          })
          .prop("disabled", disabled)
          .on("press", RadioMessage.Pressed(), { preventDefault: "always" })
          .on("key:SPC", RadioMessage.Pressed(), { preventDefault: "always" })
      )
    }
  }
})
