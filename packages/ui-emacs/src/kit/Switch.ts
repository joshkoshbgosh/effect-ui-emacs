/**
 * Emacs-native Switch toggle (`[ON ]` / `[OFF]` or custom glyphs) toggled via
 * `RET`, `SPC`, or `mouse-1`.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const SwitchProps = Schema.Struct({
  checked: Schema.Boolean,
  disabled: Schema.optional(Schema.Boolean)
})
export type SwitchProps = typeof SwitchProps.Type

export const SwitchEvents = UiSchema.TaggedEnum({
  Changed: { checked: Schema.Boolean }
})
export type SwitchEvents = typeof SwitchEvents.Type

const SwitchMessage = UiSchema.TaggedEnum({
  Toggled: {}
})

export const Switch = Emacs.component({
  name: "Switch",
  props: SwitchProps,
  model: Schema.Null,
  message: SwitchMessage,
  events: SwitchEvents
}).make({
  init: () => null,
  update: {
    Toggled: ($) =>
      $.props.disabled === true
        ? $.model
        : $.emit(SwitchEvents.Changed({ checked: !$.props.checked }))
  },
  parts: (p) => {
    const checked = p.props.checked
    const disabled = p.props.disabled === true
    const glyph = checked ? "●━ ON " : "━○ OFF"
    return {
      checked,
      disabled,
      glyph,
      root: p.part((b) =>
        b
          .attrs({
            "data-checked": checked ? "" : undefined,
            "data-unchecked": checked ? undefined : "",
            "data-disabled": disabled ? "" : undefined
          })
          .prop("disabled", disabled)
          .on("press", SwitchMessage.Toggled(), { preventDefault: "always" })
          .on("key:SPC", SwitchMessage.Toggled(), { preventDefault: "always" })
      )
    }
  }
})
