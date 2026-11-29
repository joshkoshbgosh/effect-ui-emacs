/**
 * Inline filterable Combobox for `@effect/ui-emacs/kit`.
 *
 * Combines an inline `h.input` filter with a live-filtered option list
 * navigated via `ListNavigation` (`C-n`/`C-p`, arrows, `RET` submit).
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as ListNavigation from "./ListNavigation.ts"
import { SelectOption } from "./Select.ts"

export const ComboboxProps = Schema.Struct({
  value: Schema.NullOr(Schema.String),
  options: Schema.Array(SelectOption),
  placeholder: Schema.optional(Schema.String)
})
export type ComboboxProps = typeof ComboboxProps.Type

export const ComboboxEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})
export type ComboboxEvents = typeof ComboboxEvents.Type

const ComboboxMessage = UiSchema.TaggedEnum({
  UpdatedQuery: { query: Schema.String },
  NavigatedKey: { key: Schema.String },
  SubmittedInput: {},
  PickedOption: { value: Schema.String }
})

const labelOf = (opt: SelectOption): string => opt.label ?? opt.value

const filterOptions = (
  options: ReadonlyArray<SelectOption>,
  query: string
): ReadonlyArray<SelectOption> => {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return options
  return options.filter((o) => labelOf(o).toLowerCase().includes(needle))
}

/**
 * Headless inline Combobox pairing `h.input` filtering with `ListNavigation`.
 *
 * @since 0.1.0
 */
export const Combobox = Emacs.component({
  name: "Combobox",
  props: ComboboxProps,
  model: Schema.Struct({
    query: Schema.String,
    highlightedIndex: Schema.Number
  }),
  message: ComboboxMessage,
  events: ComboboxEvents
}).make({
  init: () => ({ query: "", highlightedIndex: 0 }),
  update: {
    UpdatedQuery: ($, { query }) =>
      $.evolve({ query, highlightedIndex: 0 }),
    NavigatedKey: ($, { key }) => {
      const filtered = filterOptions($.props.options, $.model.query).filter(
        ListNavigation.available
      )
      const next = ListNavigation.target(key, {
        at: $.model.highlightedIndex,
        last: filtered.length - 1,
        orientation: "vertical",
        loop: "wrap"
      })
      return next === undefined ? $.model : $.evolve({ highlightedIndex: next })
    },
    SubmittedInput: ($) => {
      const filtered = filterOptions($.props.options, $.model.query).filter(
        ListNavigation.available
      )
      const picked = filtered[$.model.highlightedIndex] ?? filtered[0]
      if (picked === undefined) return $.model
      return $.evolve({ query: "", highlightedIndex: 0 }).emit(
        ComboboxEvents.Changed({ value: picked.value })
      )
    },
    PickedOption: ($, { value }) =>
      $.evolve({ query: "", highlightedIndex: 0 }).emit(
        ComboboxEvents.Changed({ value })
      )
  },
  parts: (p, model) => {
    const filtered = filterOptions(p.props.options, model.query)
    const available = filtered.filter(ListNavigation.available)
    const highlightedOption = available[model.highlightedIndex]

    const root = p.part((b) => {
      let next = b
      for (const chord of ["C-n", "C-p", "<down>", "<up>"]) {
        next = next.on(
          `key:${chord}`,
          ComboboxMessage.NavigatedKey({ key: chord }),
          { preventDefault: "always" }
        )
      }
      return next
    })

    const input = p.part("input", (b) =>
      b
        .prop("value", model.query)
        .prop("placeholder", p.props.placeholder ?? "Filter...")
        .on("input", ({ value }) => ComboboxMessage.UpdatedQuery({ query: value }))
        .on("submit", ComboboxMessage.SubmittedInput())
    )

    const option = (opt: SelectOption) => {
      const isSelected = opt.value === p.props.value
      const isHighlighted = highlightedOption?.value === opt.value
      return {
        selected: isSelected,
        highlighted: isHighlighted,
        label: labelOf(opt),
        item: p.part((b) =>
          b
            .attrs({
              "data-selected": isSelected ? "" : undefined,
              "data-highlighted": isHighlighted ? "" : undefined
            })
            .on("press", ComboboxMessage.PickedOption({ value: opt.value }), {
              preventDefault: "always"
            })
        )
      }
    }

    return {
      query: model.query,
      filtered,
      highlightedIndex: model.highlightedIndex,
      root,
      input,
      option
    }
  }
})
