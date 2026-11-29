import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import {
  arrayMove,
  Button,
  Calendar,
  DateField,
  DatePicker,
  RangeCalendar,
  ScrollArea,
  Separator,
  SortableList,
  VirtualList
} from "@effect/ui-emacs/kit"
import * as Schema from "effect/Schema"
import { StoryEvents, StoryProps } from "../StoryTypes.ts"

const Msg = UiSchema.TaggedEnum({
  Reordered: { items: Schema.Array(Schema.String) },
  Scrolled: { offset: Schema.Number },
  JumpVirtual: { offset: Schema.Number },
  PickedDate: { date: Schema.String },
  ChangedRange: { start: Schema.NullOr(Schema.String), end: Schema.NullOr(Schema.String) },
  ChangedDateField: { value: Schema.String },
  PickedDatePicker: { value: Schema.String }
})

const VIRTUAL_ITEMS = Array.from({ length: 500 }, (_, i) => ({
  id: `row-${i + 1}`,
  label: `Log entry #${String(i + 1).padStart(3, "0")} — marker count stays O(viewport)!`
}))

export const ListsDatesStory = Emacs.component({
  name: "ListsDatesStory",
  props: StoryProps,
  model: Schema.Struct({
    priorities: Schema.Array(Schema.String),
    scrollOffset: Schema.Number,
    virtualOffset: Schema.Number,
    selectedDate: Schema.String,
    rangeStart: Schema.NullOr(Schema.String),
    rangeEnd: Schema.NullOr(Schema.String),
    fieldDate: Schema.String,
    pickerDate: Schema.NullOr(Schema.String)
  }),
  message: Msg,
  events: StoryEvents
}).make({
  init: () => ({
    priorities: [
      "1. Preserve point & window-start on every commit",
      "2. Keep core Elisp modal-package agnostic",
      "3. Support all 3 Emacs editing paradigms",
      "4. Ship 52 idiomatic kit primitives"
    ],
    scrollOffset: 0,
    virtualOffset: 0,
    selectedDate: "2026-11-29",
    rangeStart: "2026-11-10",
    rangeEnd: "2026-11-14",
    fieldDate: "2026-11-29",
    pickerDate: "2026-12-01"
  }),
  update: {
    Reordered: ($, { items }) =>
      $.evolve({ priorities: items }).emit(
        StoryEvents.Action({
          component: "SortableList",
          event: "Reordered",
          detail: items[0] ?? ""
        })
      ),
    Scrolled: ($, { offset }) =>
      $.evolve({ scrollOffset: offset }).emit(
        StoryEvents.Action({
          component: "ScrollArea",
          event: "Scrolled",
          detail: `offset=${offset}`
        })
      ),
    JumpVirtual: ($, { offset }) =>
      $.evolve({ virtualOffset: offset }).emit(
        StoryEvents.Action({
          component: "VirtualList",
          event: "Jumped",
          detail: `offset=${offset}/500`
        })
      ),
    PickedDate: ($, { date }) =>
      $.evolve({ selectedDate: date }).emit(
        StoryEvents.Action({ component: "Calendar", event: "Selected", detail: date })
      ),
    ChangedRange: ($, { end, start }) =>
      $.evolve({ rangeStart: start, rangeEnd: end }).emit(
        StoryEvents.Action({
          component: "RangeCalendar",
          event: "Changed",
          detail: `${start ?? "?"} .. ${end ?? "?"}`
        })
      ),
    ChangedDateField: ($, { value }) =>
      $.evolve({ fieldDate: value }).emit(
        StoryEvents.Action({ component: "DateField", event: "Changed", detail: value })
      ),
    PickedDatePicker: ($, { value }) =>
      $.evolve({ pickerDate: value }).emit(
        StoryEvents.Action({ component: "DatePicker", event: "Changed", detail: value })
      )
  },
  view: (h, m) => {
    const p = h.props
    return h.col(
      h.heading.face("font-lock-keyword-face").children("1. SortableList (Org-Style M-<up> / M-<down> or Buttons)"),
      SortableList(h, {
        props: { items: m.priorities, disabled: p.disabled },
        onEmit: { Reordered: ({ items }) => Msg.Reordered({ items }) },
        view: (sl) =>
          sl.root(h.col.indent(2)).children(
            sl.items.map((label, idx) => {
              const it = sl.item(label, idx)
              return it
                .row(h.row.key(label))
                .children(
                  Button(h, {
                    disabled: p.disabled || !it.canMoveUp,
                    onPress: Msg.Reordered({ items: arrayMove(m.priorities, idx, idx - 1) })
                  }).children("[↑]"),
                  " ",
                  Button(h, {
                    disabled: p.disabled || !it.canMoveDown,
                    onPress: Msg.Reordered({ items: arrayMove(m.priorities, idx, idx + 1) })
                  }).children("[↓]"),
                  "  ",
                  label
                )
            })
          )
      }),
      Separator(h),

      h.heading.face("font-lock-keyword-face").children("2. ScrollArea & 500-Item VirtualList"),
      h.row(
        "Jump VirtualList (500 rows): ",
        Button(h, { disabled: p.disabled, onPress: Msg.JumpVirtual({ offset: 0 }) }).children("[Top (#1)]"),
        " ",
        Button(h, { disabled: p.disabled, onPress: Msg.JumpVirtual({ offset: 249 }) }).children("[Middle (#250)]"),
        " ",
        Button(h, { disabled: p.disabled, onPress: Msg.JumpVirtual({ offset: 494 }) }).children("[Bottom (#495)]")
      ),
      ScrollArea(h, {
        props: { totalLines: 500, viewportLines: 6 },
        onEmit: { Scrolled: ({ offset }) => Msg.Scrolled({ offset }) },
        view: (sa) =>
          sa.viewport(h.box.indent(2)).children(
            h.row.face("shadow").children(
              `Viewport (C-v / M-v / < / > here): scrollArea=${sa.offset}, virtualOffset=${m.virtualOffset}`
            ),
            VirtualList.renderWindow(h, {
              items: VIRTUAL_ITEMS,
              scrollOffset: m.virtualOffset + sa.offset,
              viewportSize: 5,
              overscan: 0,
              renderItem: (item) => h.row.key(item.id).children("  ", item.label)
            })
          )
      }),
      Separator(h),

      h.heading.face("font-lock-keyword-face").children("3. Calendar (f/b/n/p/</>/RET), DateField & DatePicker"),
      Calendar(h, {
        props: { value: m.selectedDate },
        onEmit: { Selected: ({ date }) => Msg.PickedDate({ date }) },
        view: (cal) =>
          cal.grid(h.box.indent(2)).children(
            h.row(
              cal.prevMonth(h.button).children("[<]"),
              "  ",
              h.b(cal.monthLabel),
              "  ",
              cal.nextMonth(h.button).children("[>]"),
              "   Selected: ",
              h.span.face("font-lock-string-face").children(m.selectedDate),
              "  Focused: ",
              h.span.face("shadow").children(cal.focusedDate)
            ),
            h.row.face("shadow").children(" Su  Mo  Tu  We  Th  Fr  Sa"),
            ...cal.weeks.map((week, wIdx) =>
              h.row.key(`w-${wIdx}`).children(
                week.map((day) => {
                  const d = cal.day(day)
                  return h.span.key(day.iso).children(
                    d
                      .button(
                        h.button.face(
                          d.selected
                            ? "highlight"
                            : d.focused
                            ? "font-lock-keyword-face"
                            : day.inCurrentMonth
                            ? undefined
                            : "shadow"
                        )
                      )
                      .children(d.label.padStart(3, " ")),
                    " "
                  )
                })
              )
            )
          )
      }),
      DateField(h, {
        props: { value: m.fieldDate, disabled: p.disabled },
        onEmit: { Changed: ({ value }) => Msg.ChangedDateField({ value }) },
        view: (df) =>
          df.root(h.row).children(
            "Segmented DateField (f/b segment, +/- step): ",
            df.segment("year")(h.button.face(df.activeSegment === "year" ? "highlight" : "button")).children(df.year),
            "-",
            df.segment("month")(h.button.face(df.activeSegment === "month" ? "highlight" : "button")).children(df.month),
            "-",
            df.segment("day")(h.button.face(df.activeSegment === "day" ? "highlight" : "button")).children(df.day)
          )
      }),
      DatePicker(h, {
        props: { value: m.pickerDate, disabled: p.disabled },
        onEmit: { Changed: ({ value }) => Msg.PickedDatePicker({ value }) },
        view: (dp) =>
          h.col(
            h.row(
              "DatePicker: ",
              dp.trigger(h.button).children(`[📅 ${dp.value ?? "Pick date..."} ${dp.open ? "▴" : "▾"}]`)
            ),
            dp.panel(
              h.box.indent(2).children(
                Calendar(h, {
                  props: { value: m.pickerDate ?? "2026-12-01" },
                  onEmit: { Selected: ({ date }) => Msg.PickedDatePicker({ value: date }) },
                  view: (cal) =>
                    cal.grid(h.col).children(
                      h.row(
                        cal.prevMonth(h.button).children("[<]"),
                        " ",
                        h.b(cal.monthLabel),
                        " ",
                        cal.nextMonth(h.button).children("[>]")
                      ),
                      ...cal.weeks.slice(0, 2).map((w, i) =>
                        h.row.key(`dp-${i}`).children(
                          w.map((day) => {
                            const d = cal.day(day)
                            return d.button(h.button.key(day.iso)).children(d.label.padStart(3, " "))
                          })
                        )
                      )
                    )
                })
              )
            )
          )
      }),
      !p.compact
        ? RangeCalendar(h, {
          props: {
            value: { start: m.rangeStart, end: m.rangeEnd },
            initialFocusedDate: "2026-11-10"
          },
          onEmit: {
            Changed: ({ value }) => Msg.ChangedRange({ start: value.start, end: value.end })
          },
          view: (rc) =>
            rc.grid(h.row).children(
              "RangeCalendar (RET twice to pick span): ",
              h.b(`${m.rangeStart ?? "?"} → ${m.rangeEnd ?? "?"}`),
              "  ",
              h.span.face("shadow").children(`(focused=${rc.focusedDate}, f/b/n/p + RET)`)
            )
        })
        : undefined
    )
  }
})
