/**
 * Headless Field primitive tracking touched, dirty, disabled, and validation
 * error state for a single form control.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const FieldProps = Schema.Struct({
  name: Schema.String,
  invalid: Schema.optional(Schema.Boolean),
  error: Schema.optional(Schema.NullOr(Schema.String)),
  disabled: Schema.optional(Schema.Boolean),
  required: Schema.optional(Schema.Boolean)
})
export type FieldProps = typeof FieldProps.Type

const FieldMessage = UiSchema.TaggedEnum({
  Blurred: {},
  Edited: {}
})

const flag = (on: boolean): string | undefined => (on ? "" : undefined)

export const Field = Emacs.component({
  name: "Field",
  props: FieldProps,
  model: Schema.Struct({
    touched: Schema.Boolean,
    dirty: Schema.Boolean
  }),
  message: FieldMessage,
  shares: {
    value: ({ model, props }) => ({
      name: props.name,
      touched: model.touched,
      dirty: model.dirty,
      invalid: props.invalid === true || (props.error !== undefined && props.error !== null),
      error: props.error ?? null,
      disabled: props.disabled === true
    }),
    receives: []
  }
}).make({
  init: () => ({ touched: false, dirty: false }),
  update: {
    Blurred: ($) => $.evolve({ touched: true }),
    Edited: ($) => $.evolve({ dirty: true })
  },
  parts: (p, model) => {
    const invalid =
      p.props.invalid === true ||
      (p.props.error !== undefined && p.props.error !== null)
    const disabled = p.props.disabled === true
    const errorText = p.props.error ?? null

    const root = p.part((b) =>
      b.attrs({
        "data-name": p.props.name,
        "data-touched": flag(model.touched),
        "data-dirty": flag(model.dirty),
        "data-invalid": flag(invalid),
        "data-disabled": flag(disabled)
      })
    )

    const label = p.part((b) =>
      b.attrs({ "data-invalid": flag(invalid), "data-disabled": flag(disabled) })
    )

    const control = p.part((b) =>
      b
        .attrs({ "data-invalid": flag(invalid) })
        .prop("disabled", disabled)
        .on("blur", FieldMessage.Blurred())
        .on("input", FieldMessage.Edited())
    )

    const description = p.part((b) => b.prop("face", "shadow"))

    const errorPart = p.part((b) =>
      b.attr("data-error", "").prop("face", "error")
    )

    const error = View.wrapPart(
      errorPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        errorText !== null ? (errorPart(element) as any) : undefined
    )

    return {
      name: p.props.name,
      touched: model.touched,
      dirty: model.dirty,
      invalid,
      disabled,
      errorText,
      root,
      label,
      control,
      description,
      error
    }
  }
})
