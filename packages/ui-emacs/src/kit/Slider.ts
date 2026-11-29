/**
 * Interactive Emacs-native Slider (`────●────── 42`) controlled via
 * `f`/`b`, `C-f`/`C-b`, `+`/`-`, arrows, `M-<` (min), and `M->` (max).
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const SliderProps = Schema.Struct({
  value: Schema.Number,
  min: Schema.optional(Schema.Number),
  max: Schema.optional(Schema.Number),
  step: Schema.optional(Schema.Number),
  largeStep: Schema.optional(Schema.Number),
  width: Schema.optional(Schema.Number),
  disabled: Schema.optional(Schema.Boolean)
})
export type SliderProps = typeof SliderProps.Type

export const SliderEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.Number }
})
export type SliderEvents = typeof SliderEvents.Type

const SliderMessage = UiSchema.TaggedEnum({
  Stepped: { delta: Schema.Number },
  JumpedTo: { value: Schema.Number }
})

const clampStep = (value: number, min: number, max: number, step: number): number => {
  const clamped = Math.max(min, Math.min(max, value))
  if (step <= 0) return clamped
  const snapped = Math.round((clamped - min) / step) * step + min
  return Number(Math.max(min, Math.min(max, snapped)).toFixed(6))
}

export const formatTrack = (
  value: number,
  min: number,
  max: number,
  width = 20
): string => {
  const w = Math.max(2, width)
  const ratio = max <= min ? 0 : Math.max(0, Math.min(1, (value - min) / (max - min)))
  const pos = Math.round(ratio * (w - 1))
  return `${"━".repeat(pos)}●${"─".repeat(Math.max(0, w - 1 - pos))}`
}

export const Slider = Emacs.component({
  name: "Slider",
  props: SliderProps,
  model: Schema.Null,
  message: SliderMessage,
  events: SliderEvents
}).make({
  init: () => null,
  update: {
    Stepped: ($, { delta }) => {
      if ($.props.disabled === true) return $.model
      const min = $.props.min ?? 0
      const max = $.props.max ?? 100
      const step = $.props.step ?? 1
      const next = clampStep($.props.value + delta, min, max, step)
      return next === $.props.value ? $.model : $.emit(SliderEvents.Changed({ value: next }))
    },
    JumpedTo: ($, { value }) => {
      if ($.props.disabled === true) return $.model
      const min = $.props.min ?? 0
      const max = $.props.max ?? 100
      const step = $.props.step ?? 1
      const next = clampStep(value, min, max, step)
      return next === $.props.value ? $.model : $.emit(SliderEvents.Changed({ value: next }))
    }
  },
  parts: (p) => {
    const min = p.props.min ?? 0
    const max = p.props.max ?? 100
    const step = p.props.step ?? 1
    const large = p.props.largeStep ?? step * 10
    const width = p.props.width ?? 20
    const disabled = p.props.disabled === true
    const track = formatTrack(p.props.value, min, max, width)

    return {
      value: p.props.value,
      min,
      max,
      disabled,
      track,
      control: p.part((b) =>
        b
          .prop("disabled", disabled)
          .on("key:+", SliderMessage.Stepped({ delta: step }), { preventDefault: "always" })
          .on("key:-", SliderMessage.Stepped({ delta: -step }), { preventDefault: "always" })
          .on("key:f", SliderMessage.Stepped({ delta: step }), { preventDefault: "always" })
          .on("key:b", SliderMessage.Stepped({ delta: -step }), { preventDefault: "always" })
          .on("key:<right>", SliderMessage.Stepped({ delta: step }), { preventDefault: "always" })
          .on("key:<left>", SliderMessage.Stepped({ delta: -step }), { preventDefault: "always" })
          .on("key:C-f", SliderMessage.Stepped({ delta: large }), { preventDefault: "always" })
          .on("key:C-b", SliderMessage.Stepped({ delta: -large }), { preventDefault: "always" })
          .on("key:M-<", SliderMessage.JumpedTo({ value: min }), { preventDefault: "always" })
          .on("key:M->", SliderMessage.JumpedTo({ value: max }), { preventDefault: "always" })
      )
    }
  }
})
