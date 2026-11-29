/**
 * Emacs-native OTP / verification code field (`[ 4 ] [ 2 ] [ _ ] [ _ ]`).
 *
 * Sanitizes input to `length` characters (digits by default) and emits
 * `Changed` + `Completed` when all slots are filled.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const OTPFieldProps = Schema.Struct({
  value: Schema.String,
  length: Schema.Number,
  alphanumeric: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean)
})
export type OTPFieldProps = typeof OTPFieldProps.Type

export const OTPFieldEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
  Completed: { value: Schema.String }
})
export type OTPFieldEvents = typeof OTPFieldEvents.Type

const OTPFieldMessage = UiSchema.TaggedEnum({
  Typed: { raw: Schema.String }
})

export const sanitizeOtp = (
  raw: string,
  length: number,
  alphanumeric = false
): string => {
  const cleaned = alphanumeric
    ? raw.replace(/[^a-zA-Z0-9]/g, "")
    : raw.replace(/[^0-9]/g, "")
  return cleaned.slice(0, Math.max(0, length))
}

export const formatOtpSlots = (value: string, length: number): string => {
  const slots: Array<string> = []
  for (let i = 0; i < length; i++) {
    const ch = value[i] ?? "_"
    slots.push(`[ ${ch} ]`)
  }
  return slots.join(" ")
}

export const OTPField = Emacs.component({
  name: "OTPField",
  props: OTPFieldProps,
  model: Schema.Null,
  message: OTPFieldMessage,
  events: OTPFieldEvents
}).make({
  init: () => null,
  update: {
    Typed: ($, { raw }) => {
      if ($.props.disabled === true) return $.model
      const next = sanitizeOtp(raw, $.props.length, $.props.alphanumeric === true)
      if (next === $.props.value) return $.model
      const step = $.emit(OTPFieldEvents.Changed({ value: next }))
      return next.length === $.props.length
        ? step.emit(OTPFieldEvents.Completed({ value: next }))
        : step
    }
  },
  parts: (p) => {
    const disabled = p.props.disabled === true
    const slots = Array.from({ length: p.props.length }, (_, i) => ({
      index: i,
      char: p.props.value[i] ?? null,
      active: i === Math.min(p.props.value.length, p.props.length - 1)
    }))
    return {
      value: p.props.value,
      slots,
      formatted: formatOtpSlots(p.props.value, p.props.length),
      disabled,
      root: p.part((b) => b.attr("data-complete", p.props.value.length === p.props.length ? "" : undefined)),
      input: p.part("input", (b) =>
        b
          .prop("value", p.props.value)
          .prop("disabled", disabled)
          .on("input", ({ value }) => OTPFieldMessage.Typed({ raw: value }))
      )
    }
  }
})
