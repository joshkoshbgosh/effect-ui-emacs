/**
 * Headless Fieldset grouping related form fields with a legend and shared
 * `disabled` state.
 *
 * @since 0.1.0
 */
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const FieldsetProps = Schema.Struct({
  disabled: Schema.optional(Schema.Boolean)
})
export type FieldsetProps = typeof FieldsetProps.Type

export const Fieldset = Emacs.component({
  name: "Fieldset",
  props: FieldsetProps,
  model: Schema.Null,
  message: Schema.Never,
  shares: {
    value: ({ props }) => ({ disabled: props.disabled === true }),
    receives: []
  }
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => {
    const disabled = p.props.disabled === true
    return {
      disabled,
      root: p.part((b) => b.attr("data-disabled", disabled ? "" : undefined)),
      legend: p.part((b) => b.prop("face", disabled ? "shadow" : "bold"))
    }
  }
})
