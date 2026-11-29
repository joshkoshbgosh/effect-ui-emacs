/**
 * Emacs-native interactive Calendar (`M-x calendar` / Org date-picker style)
 * with pure Gregorian ISO `YYYY-MM-DD` grid math and Emacs navigation chords:
 * `f`/`b`/arrows (±1 day), `n`/`p`/arrows (±1 week), `[`/`]` (±1 month), `RET` select.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export interface IsoDateParts {
  readonly year: number
  readonly month: number // 1..12
  readonly day: number // 1..31
}

const pad2 = (n: number): string => String(n).padStart(2, "0")
const pad4 = (n: number): string => String(n).padStart(4, "0")

export const formatIso = (parts: IsoDateParts): string =>
  `${pad4(parts.year)}-${pad2(parts.month)}-${pad2(parts.day)}`

export const parseIso = (iso: string): IsoDateParts | undefined => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (m === null) return undefined
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12) return undefined
  const maxDay = daysInMonth(year, month)
  if (day < 1 || day > maxDay) return undefined
  return { year, month, day }
}

export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate()

export const dayOfWeek = (year: number, month: number, day: number): number =>
  new Date(Date.UTC(year, month - 1, day)).getUTCDay() // 0 = Sun .. 6 = Sat

export const addDays = (iso: string, delta: number): string => {
  const p = parseIso(iso)
  if (p === undefined) return iso
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + delta))
  return formatIso({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate()
  })
}

export const addMonths = (iso: string, delta: number): string => {
  const p = parseIso(iso)
  if (p === undefined) return iso
  const totalMonths = p.year * 12 + (p.month - 1) + delta
  const year = Math.floor(totalMonths / 12)
  const month = ((totalMonths % 12) + 12) % 12 + 1
  const day = Math.min(p.day, daysInMonth(year, month))
  return formatIso({ year, month, day })
}

export const compareIso = (a: string, b: string): -1 | 0 | 1 =>
  a < b ? -1 : a > b ? 1 : 0

export const MONTH_NAMES: ReadonlyArray<string> = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
]

export const WEEKDAY_HEADERS: ReadonlyArray<string> = [
  "Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"
]

export interface CalendarCell {
  readonly iso: string
  readonly day: number
  readonly inCurrentMonth: boolean
}

/**
 * Generates a 6x7 (or 5x7) grid of week rows covering `year`-`month`.
 *
 * @since 0.1.0
 */
export const monthGrid = (
  year: number,
  month: number
): ReadonlyArray<ReadonlyArray<CalendarCell>> => {
  const firstDow = dayOfWeek(year, month, 1)
  const firstIso = formatIso({ year, month, day: 1 })
  const startIso = addDays(firstIso, -firstDow)
  const days = daysInMonth(year, month)
  const totalSlots = Math.ceil((firstDow + days) / 7) * 7
  const weeks: Array<Array<CalendarCell>> = []
  let row: Array<CalendarCell> = []
  for (let i = 0; i < totalSlots; i++) {
    const iso = addDays(startIso, i)
    const parts = parseIso(iso)!
    row.push({
      iso,
      day: parts.day,
      inCurrentMonth: parts.year === year && parts.month === month
    })
    if (row.length === 7) {
      weeks.push(row)
      row = []
    }
  }
  return weeks
}

export const CalendarProps = Schema.Struct({
  value: Schema.NullOr(Schema.String),
  initialFocusedDate: Schema.optional(Schema.String),
  min: Schema.optional(Schema.String),
  max: Schema.optional(Schema.String)
})
export type CalendarProps = typeof CalendarProps.Type

export const CalendarEvents = UiSchema.TaggedEnum({
  Selected: { date: Schema.String }
})
export type CalendarEvents = typeof CalendarEvents.Type

const CalendarMessage = UiSchema.TaggedEnum({
  MovedDays: { delta: Schema.Number },
  MovedMonths: { delta: Schema.Number },
  FocusedDate: { date: Schema.String },
  PickedDate: { date: Schema.String }
})

const inBounds = (
  iso: string,
  min: string | undefined,
  max: string | undefined
): boolean => {
  if (min !== undefined && compareIso(iso, min) < 0) return false
  if (max !== undefined && compareIso(iso, max) > 0) return false
  return true
}

export const Calendar = Emacs.component({
  name: "Calendar",
  props: CalendarProps,
  model: Schema.Struct({ focusedDate: Schema.String }),
  message: CalendarMessage,
  events: CalendarEvents
}).make({
  init: ({ props }) => ({
    focusedDate: props.value ?? props.initialFocusedDate ?? "2026-01-01"
  }),
  update: {
    MovedDays: ($, { delta }) => {
      const next = addDays($.model.focusedDate, delta)
      return inBounds(next, $.props.min, $.props.max)
        ? $.evolve({ focusedDate: next })
        : $.model
    },
    MovedMonths: ($, { delta }) => {
      const next = addMonths($.model.focusedDate, delta)
      return inBounds(next, $.props.min, $.props.max)
        ? $.evolve({ focusedDate: next })
        : $.model
    },
    FocusedDate: ($, { date }) =>
      inBounds(date, $.props.min, $.props.max)
        ? $.evolve({ focusedDate: date })
        : $.model,
    PickedDate: ($, { date }) =>
      inBounds(date, $.props.min, $.props.max)
        ? $.evolve({ focusedDate: date }).emit(CalendarEvents.Selected({ date }))
        : $.model
  },
  parts: (p, model) => {
    const parts = parseIso(model.focusedDate) ?? { year: 2026, month: 1, day: 1 }
    const weeks = monthGrid(parts.year, parts.month)
    const monthLabel = `${MONTH_NAMES[parts.month - 1]!} ${parts.year}`

    return {
      focusedDate: model.focusedDate,
      selectedDate: p.props.value,
      monthLabel,
      weekdays: WEEKDAY_HEADERS,
      weeks,
      grid: p.part((b) =>
        b
          .attr("data-calendar", "")
          .on("key:f", CalendarMessage.MovedDays({ delta: 1 }), { preventDefault: "always" })
          .on("key:b", CalendarMessage.MovedDays({ delta: -1 }), { preventDefault: "always" })
          .on("key:<right>", CalendarMessage.MovedDays({ delta: 1 }), { preventDefault: "always" })
          .on("key:<left>", CalendarMessage.MovedDays({ delta: -1 }), { preventDefault: "always" })
          .on("key:n", CalendarMessage.MovedDays({ delta: 7 }), { preventDefault: "always" })
          .on("key:p", CalendarMessage.MovedDays({ delta: -7 }), { preventDefault: "always" })
          .on("key:<down>", CalendarMessage.MovedDays({ delta: 7 }), { preventDefault: "always" })
          .on("key:<up>", CalendarMessage.MovedDays({ delta: -7 }), { preventDefault: "always" })
          .on("key:[", CalendarMessage.MovedMonths({ delta: -1 }), { preventDefault: "always" })
          .on("key:]", CalendarMessage.MovedMonths({ delta: 1 }), { preventDefault: "always" })
          .on("press", CalendarMessage.PickedDate({ date: model.focusedDate }), {
            preventDefault: "always"
          })
      ),
      prevMonth: p.part((b) =>
        b.on("press", CalendarMessage.MovedMonths({ delta: -1 }), { preventDefault: "always" })
      ),
      nextMonth: p.part((b) =>
        b.on("press", CalendarMessage.MovedMonths({ delta: 1 }), { preventDefault: "always" })
      ),
      day: (cell: CalendarCell) => {
        const selected = p.props.value === cell.iso
        const focused = model.focusedDate === cell.iso
        const disabled = !inBounds(cell.iso, p.props.min, p.props.max)
        return {
          selected,
          focused,
          disabled,
          label: String(cell.day).padStart(2, " "),
          button: p.part((b) =>
            b
              .attrs({
                "data-date": cell.iso,
                "data-selected": selected ? "" : undefined,
                "data-focused": focused ? "" : undefined,
                "data-outside-month": cell.inCurrentMonth ? undefined : ""
              })
              .prop("disabled", disabled)
              .on("press", CalendarMessage.PickedDate({ date: cell.iso }), {
                preventDefault: "always"
              })
          )
        }
      }
    }
  }
})
