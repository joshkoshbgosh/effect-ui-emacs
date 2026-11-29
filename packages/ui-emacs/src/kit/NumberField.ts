/**
 * Emacs-native NumberField with inline numeric editing, `-`/`+` increment
 * buttons, min/max clamping, and `p`/`n`/arrow stepping.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const NumberFieldProps = Schema.Struct({
  value: Schema.NullOr(Schema.Number),
  min: Schema.optional(Schema.Number),
  max: Schema.optional(Schema.Number),
  step: Schema.optional(Schema.Number),
  disabled: Schema.optional(Schema.Boolean)
})
export type NumberFieldProps = typeof NumberFieldProps.Type

export const NumberFieldEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.NullOr(Schema.Number) }
})
export type NumberFieldEvents = typeof NumberFieldEvents.Type

const NumberFieldMessage = UiSchema.TaggedEnum({
  Stepped: { direction: Schema.Literals([1, -1]) },
  TypedText: { text: Schema.String }
})

const clampNumber = (
  value: number,
  min: number | undefined,
  max: number | undefined
): number => {
  let out = value
  if (min !== undefined && out < min) out = min
  if (max !== undefined && out > max) out = max
  return Number(out.toFixed(6))
}

export const NumberField = Emacs.component({
  name: "NumberField",
  props: NumberFieldProps,
  model: Schema.Null,
  message: NumberFieldMessage,
  events: NumberFieldEvents
}).make({
  init: () => null,
  update: {
    Stepped: ($, { direction }) => {
      if ($.props.disabled === true) return $.model
      const step = $.props.step ?? 1
      const base = $.props.value ?? $.props.min ?? 0
      const next = clampNumber(base + direction * step, $.props.min, $.props.max)
      return next === $.props.value
        ? $.model
        : $.emit(NumberFieldEvents.Changed({ value: next }))
    },
    TypedText: ($, { text }) => {
      if ($.props.disabled === true) return $.model
      const trimmed = text.trim()
      if (trimmed.length === 0) {
        return $.props.value === null
          ? $.model
          : $.emit(NumberFieldEvents.Changed({ value: null }))
      }
      const parsed = Number(trimmed)
      if (!Number.isFinite(parsed)) return $.model
      const next = clampNumber(parsed, $.props.min, $.props.max)
      return next === $.props.value
        ? $.model
        : $.emit(NumberFieldEvents.Changed({ value: next }))
    }
  },
  parts: (p) => {
    const disabled = p.props.disabled === true
    const textValue = p.props.value === null ? "" : String(p.props.value)
    return {
      value: p.props.value,
      textValue,
      disabled,
      root: p.part((b) =>
        b
          .on("key:+", NumberFieldMessage.Stepped({ direction: 1 }), { preventDefault: "always" })
          .on("key:-", NumberFieldMessage.Stepped({ direction: -1 }), { preventDefault: "always" })
          .on("key:<up>", NumberFieldMessage.Stepped({ direction: 1 }), { preventDefault: "always" })
          .on("key:<down>", NumberFieldMessage.Stepped({ direction: -1 }), { preventDefault: "always" })
      ),
      input: p.part("input", (b) =>
        b
          .prop("value", textValue)
          .prop("disabled", disabled)
          .on("input", ({ value }) => NumberFieldMessage.TypedText({ text: value }))
      ),
      increment: p.part((b) =>
        b
          .prop("disabled", disabled)
          .on("press", NumberFieldMessage.Stepped({ direction: 1 }), { preventDefault: "always" })
      ),
      decrement: p.part((b) =>
        b
          .prop("disabled", disabled)
          .on("press", NumberFieldMessage.Stepped({ direction: -1 }), { preventDefault: "always" })
      )
    }
  }
})
