/**
 * Segmented ISO DateField (`YYYY-MM-DD`) with `f`/`b` segment cycling
 * (`year` | `month` | `day`) and `+`/`-`/`<up>`/`<down>` stepping.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import { daysInMonth, formatIso, parseIso } from "./Calendar.ts"

export const DateSegment = Schema.Literals(["year", "month", "day"])
export type DateSegment = typeof DateSegment.Type

const segments: ReadonlyArray<DateSegment> = ["year", "month", "day"]

export const DateFieldProps = Schema.Struct({
  value: Schema.String,
  disabled: Schema.optional(Schema.Boolean)
})
export type DateFieldProps = typeof DateFieldProps.Type

export const DateFieldEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})
export type DateFieldEvents = typeof DateFieldEvents.Type

const DateFieldMessage = UiSchema.TaggedEnum({
  SelectedSegment: { segment: DateSegment },
  CycledSegment: { delta: Schema.Literals([-1, 1]) },
  SteppedSegment: { delta: Schema.Literals([-1, 1]) }
})

export const DateField = Emacs.component({
  name: "DateField",
  props: DateFieldProps,
  model: Schema.Struct({ activeSegment: DateSegment }),
  message: DateFieldMessage,
  events: DateFieldEvents
}).make({
  init: () => ({ activeSegment: "day" }),
  update: {
    SelectedSegment: ($, { segment }) => $.evolve({ activeSegment: segment }),
    CycledSegment: ($, { delta }) => {
      const idx = segments.indexOf($.model.activeSegment)
      const next = segments[(idx + delta + segments.length) % segments.length]!
      return $.evolve({ activeSegment: next })
    },
    SteppedSegment: ($, { delta }) => {
      if ($.props.disabled === true) return $.model
      const p = parseIso($.props.value) ?? { year: 2026, month: 1, day: 1 }
      let { day, month, year } = p
      if ($.model.activeSegment === "year") {
        year = Math.max(1, year + delta)
        day = Math.min(day, daysInMonth(year, month))
      } else if ($.model.activeSegment === "month") {
        month = ((month - 1 + delta + 12) % 12) + 1
        day = Math.min(day, daysInMonth(year, month))
      } else {
        const maxDay = daysInMonth(year, month)
        day = ((day - 1 + delta + maxDay) % maxDay) + 1
      }
      return $.emit(DateFieldEvents.Changed({ value: formatIso({ year, month, day }) }))
    }
  },
  parts: (p, model) => {
    const parsed = parseIso(p.props.value) ?? { year: 2026, month: 1, day: 1 }
    const disabled = p.props.disabled === true
    return {
      value: p.props.value,
      activeSegment: model.activeSegment,
      year: String(parsed.year).padStart(4, "0"),
      month: String(parsed.month).padStart(2, "0"),
      day: String(parsed.day).padStart(2, "0"),
      disabled,
      root: p.part((b) =>
        b
          .on("key:f", DateFieldMessage.CycledSegment({ delta: 1 }), { preventDefault: "always" })
          .on("key:b", DateFieldMessage.CycledSegment({ delta: -1 }), { preventDefault: "always" })
          .on("key:+", DateFieldMessage.SteppedSegment({ delta: 1 }), { preventDefault: "always" })
          .on("key:-", DateFieldMessage.SteppedSegment({ delta: -1 }), { preventDefault: "always" })
          .on("key:<up>", DateFieldMessage.SteppedSegment({ delta: 1 }), { preventDefault: "always" })
          .on("key:<down>", DateFieldMessage.SteppedSegment({ delta: -1 }), { preventDefault: "always" })
      ),
      segment: (seg: DateSegment) =>
        p.part((b) =>
          b
            .attr("data-active", model.activeSegment === seg ? "" : undefined)
            .on("press", DateFieldMessage.SelectedSegment({ segment: seg }), {
              preventDefault: "always"
            })
        )
    }
  }
})
