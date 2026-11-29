/**
 * Headless DatePicker combining a trigger, `Dismissal`, and open/closed
 * state for pairing `DateField` + `Calendar`.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as Dismissal from "./Dismissal.ts"

export const DatePickerProps = Schema.Struct({
  value: Schema.NullOr(Schema.String),
  disabled: Schema.optional(Schema.Boolean)
})
export type DatePickerProps = typeof DatePickerProps.Type

export const DatePickerEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})
export type DatePickerEvents = typeof DatePickerEvents.Type

const DatePickerMessage = UiSchema.TaggedEnum({
  Toggled: {},
  Closed: {},
  Picked: { date: Schema.String }
})

export const DatePicker = Emacs.component({
  name: "DatePicker",
  props: DatePickerProps,
  model: Schema.Struct({ open: Schema.Boolean }),
  message: DatePickerMessage,
  events: DatePickerEvents
}).make({
  init: () => ({ open: false }),
  update: {
    Toggled: ($) =>
      $.props.disabled === true ? $.model : $.evolve({ open: (o) => !o }),
    Closed: ($) => $.evolve({ open: false }),
    Picked: ($, { date }) =>
      $.evolve({ open: false }).emit(DatePickerEvents.Changed({ value: date }))
  },
  parts: (p, model) => {
    const disabled = p.props.disabled === true
    const panelPart = p.part((b) => {
      let next = b.attr("data-date-picker", "")
      for (const chord of Dismissal.dismissChords()) {
        next = next.on(`key:${chord}`, DatePickerMessage.Closed(), {
          preventDefault: "always"
        })
      }
      return next
    })
    const panel = View.wrapPart(
      panelPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        model.open ? (panelPart(element) as any) : undefined
    )
    return {
      open: model.open,
      value: p.props.value,
      disabled,
      selectDate: (date: string) => DatePickerMessage.Picked({ date }),
      trigger: p.part((b) =>
        b
          .prop("disabled", disabled)
          .on("press", DatePickerMessage.Toggled(), { preventDefault: "always" })
      ),
      panel
    }
  }
})
