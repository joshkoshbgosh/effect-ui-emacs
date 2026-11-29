/**
 * Headless Form container managing submission (`C-c C-c` or submit button)
 * and field error maps.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const FormProps = Schema.Struct({
  errors: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  disabled: Schema.optional(Schema.Boolean)
})
export type FormProps = typeof FormProps.Type

export const FormEvents = UiSchema.TaggedEnum({
  Submitted: {}
})
export type FormEvents = typeof FormEvents.Type

const FormMessage = UiSchema.TaggedEnum({
  RequestedSubmit: {}
})

export const Form = Emacs.component({
  name: "Form",
  props: FormProps,
  model: Schema.Struct({ submitCount: Schema.Number }),
  message: FormMessage,
  events: FormEvents,
  shares: {
    value: ({ model, props }) => ({
      errors: props.errors ?? {},
      submitCount: model.submitCount,
      disabled: props.disabled === true
    }),
    receives: ["RequestedSubmit"]
  }
}).make({
  init: () => ({ submitCount: 0 }),
  update: {
    RequestedSubmit: ($) =>
      $.props.disabled === true
        ? $.model
        : $.evolve({ submitCount: (n) => n + 1 }).emit(FormEvents.Submitted())
  },
  parts: (p, model) => {
    const errors = p.props.errors ?? {}
    const disabled = p.props.disabled === true
    return {
      submitCount: model.submitCount,
      hasErrors: Object.keys(errors).length > 0,
      errorEntries: Object.entries(errors),
      disabled,
      errorFor: (name: string): string | null => errors[name] ?? null,
      root: p.part((b) =>
        b
          .attr("data-disabled", disabled ? "" : undefined)
          .on("key:C-c C-c", FormMessage.RequestedSubmit(), {
            preventDefault: "always"
          })
      ),
      submit: p.part((b) =>
        b
          .prop("disabled", disabled)
          .on("press", FormMessage.RequestedSubmit(), { preventDefault: "always" })
      )
    }
  }
})
