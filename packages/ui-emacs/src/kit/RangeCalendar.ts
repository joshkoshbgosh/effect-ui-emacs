/**
 * Date range selection calendar (`start` .. `end`) built on `Calendar`'s
 * pure Gregorian ISO grid math.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import {
  addDays,
  addMonths,
  type CalendarCell,
  compareIso,
  MONTH_NAMES,
  monthGrid,
  parseIso,
  WEEKDAY_HEADERS
} from "./Calendar.ts"

export const DateRange = Schema.Struct({
  start: Schema.NullOr(Schema.String),
  end: Schema.NullOr(Schema.String)
})
export type DateRange = typeof DateRange.Type

export const RangeCalendarProps = Schema.Struct({
  value: DateRange,
  initialFocusedDate: Schema.optional(Schema.String)
})
export type RangeCalendarProps = typeof RangeCalendarProps.Type

export const RangeCalendarEvents = UiSchema.TaggedEnum({
  Changed: { value: DateRange }
})
export type RangeCalendarEvents = typeof RangeCalendarEvents.Type

const RangeCalendarMessage = UiSchema.TaggedEnum({
  MovedDays: { delta: Schema.Number },
  MovedMonths: { delta: Schema.Number },
  PickedDate: { date: Schema.String }
})

export const RangeCalendar = Emacs.component({
  name: "RangeCalendar",
  props: RangeCalendarProps,
  model: Schema.Struct({ focusedDate: Schema.String }),
  message: RangeCalendarMessage,
  events: RangeCalendarEvents
}).make({
  init: ({ props }) => ({
    focusedDate: props.value.start ?? props.initialFocusedDate ?? "2026-01-01"
  }),
  update: {
    MovedDays: ($, { delta }) =>
      $.evolve({ focusedDate: addDays($.model.focusedDate, delta) }),
    MovedMonths: ($, { delta }) =>
      $.evolve({ focusedDate: addMonths($.model.focusedDate, delta) }),
    PickedDate: ($, { date }) => {
      const { end, start } = $.props.value
      const next: DateRange =
        start === null || end !== null
          ? { start: date, end: null }
          : compareIso(date, start) < 0
          ? { start: date, end: start }
          : { start, end: date }
      return $.evolve({ focusedDate: date }).emit(
        RangeCalendarEvents.Changed({ value: next })
      )
    }
  },
  parts: (p, model) => {
    const parts = parseIso(model.focusedDate) ?? { year: 2026, month: 1, day: 1 }
    const weeks = monthGrid(parts.year, parts.month)
    const { end, start } = p.props.value

    return {
      focusedDate: model.focusedDate,
      monthLabel: `${MONTH_NAMES[parts.month - 1]!} ${parts.year}`,
      weekdays: WEEKDAY_HEADERS,
      weeks,
      grid: p.part((b) =>
        b
          .on("key:f", RangeCalendarMessage.MovedDays({ delta: 1 }), { preventDefault: "always" })
          .on("key:b", RangeCalendarMessage.MovedDays({ delta: -1 }), { preventDefault: "always" })
          .on("key:n", RangeCalendarMessage.MovedDays({ delta: 7 }), { preventDefault: "always" })
          .on("key:p", RangeCalendarMessage.MovedDays({ delta: -7 }), { preventDefault: "always" })
          .on("key:[", RangeCalendarMessage.MovedMonths({ delta: -1 }), { preventDefault: "always" })
          .on("key:]", RangeCalendarMessage.MovedMonths({ delta: 1 }), { preventDefault: "always" })
          .on("press", RangeCalendarMessage.PickedDate({ date: model.focusedDate }), {
            preventDefault: "always"
          })
      ),
      day: (cell: CalendarCell) => {
        const isStart = start === cell.iso
        const isEnd = end === cell.iso
        const inRange =
          start !== null &&
          end !== null &&
          compareIso(cell.iso, start) >= 0 &&
          compareIso(cell.iso, end) <= 0
        return {
          isStart,
          isEnd,
          inRange,
          focused: model.focusedDate === cell.iso,
          label: String(cell.day).padStart(2, " "),
          button: p.part((b) =>
            b
              .attrs({
                "data-date": cell.iso,
                "data-range-start": isStart ? "" : undefined,
                "data-range-end": isEnd ? "" : undefined,
                "data-in-range": inRange ? "" : undefined
              })
              .on("press", RangeCalendarMessage.PickedDate({ date: cell.iso }), {
                preventDefault: "always"
              })
          )
        }
      }
    }
  }
})
