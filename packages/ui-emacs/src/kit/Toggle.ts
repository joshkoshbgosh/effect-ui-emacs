/**
 * Headless Toggle button for `@effect/ui-emacs/kit`.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const ToggleProps = Schema.Struct({
  pressed: Schema.Boolean,
  disabled: Schema.optional(Schema.Boolean)
})
export type ToggleProps = typeof ToggleProps.Type

export const ToggleEvents = UiSchema.TaggedEnum({
  PressedChanged: { pressed: Schema.Boolean }
})
export type ToggleEvents = typeof ToggleEvents.Type

const ToggleMessage = UiSchema.TaggedEnum({
  Clicked: {}
})

export const Toggle = Emacs.component({
  name: "Toggle",
  props: ToggleProps,
  model: Schema.Null,
  message: ToggleMessage,
  events: ToggleEvents
}).make({
  init: () => null,
  update: {
    Clicked: ($) =>
      $.props.disabled === true
        ? $.model
        : $.emit(ToggleEvents.PressedChanged({ pressed: !$.props.pressed }))
  },
  parts: (p) => {
    const pressed = p.props.pressed
    const disabled = p.props.disabled === true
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
          .on("press", ToggleMessage.Clicked(), { preventDefault: "always" })
          .on("key:SPC", ToggleMessage.Clicked(), { preventDefault: "always" })
      )
    }
  }
})
