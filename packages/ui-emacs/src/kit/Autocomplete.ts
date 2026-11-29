/**
 * Free-text Autocomplete: inline `h.input` paired with live filtered
 * suggestions where submitting either picks the highlighted suggestion or
 * accepts the user's custom typed text.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as ListNavigation from "./ListNavigation.ts"

export const AutocompleteProps = Schema.Struct({
  value: Schema.String,
  suggestions: Schema.Array(Schema.String),
  placeholder: Schema.optional(Schema.String)
})
export type AutocompleteProps = typeof AutocompleteProps.Type

export const AutocompleteEvents = UiSchema.TaggedEnum({
  ValueChanged: { value: Schema.String },
  Submitted: { value: Schema.String }
})
export type AutocompleteEvents = typeof AutocompleteEvents.Type

const AutocompleteMessage = UiSchema.TaggedEnum({
  Typed: { value: Schema.String },
  NavigatedKey: { key: Schema.String },
  SubmittedInput: {},
  PickedSuggestion: { suggestion: Schema.String }
})

const filterSuggestions = (
  suggestions: ReadonlyArray<string>,
  query: string
): ReadonlyArray<string> => {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return suggestions
  return suggestions.filter((s) => s.toLowerCase().includes(needle))
}

export const Autocomplete = Emacs.component({
  name: "Autocomplete",
  props: AutocompleteProps,
  model: Schema.Struct({ highlightedIndex: Schema.Number }),
  message: AutocompleteMessage,
  events: AutocompleteEvents
}).make({
  init: () => ({ highlightedIndex: -1 }),
  update: {
    Typed: ($, { value }) =>
      $.evolve({ highlightedIndex: -1 }).emit(
        AutocompleteEvents.ValueChanged({ value })
      ),
    NavigatedKey: ($, { key }) => {
      const filtered = filterSuggestions($.props.suggestions, $.props.value)
      const next = ListNavigation.target(key, {
        at: $.model.highlightedIndex,
        last: filtered.length - 1,
        orientation: "vertical",
        loop: "escape"
      })
      return next === undefined ? $.model : $.evolve({ highlightedIndex: next })
    },
    SubmittedInput: ($) => {
      const filtered = filterSuggestions($.props.suggestions, $.props.value)
      const picked = $.model.highlightedIndex >= 0
        ? filtered[$.model.highlightedIndex]
        : undefined
      const finalValue = picked ?? $.props.value
      return $.evolve({ highlightedIndex: -1 })
        .emit(AutocompleteEvents.ValueChanged({ value: finalValue }))
        .emit(AutocompleteEvents.Submitted({ value: finalValue }))
    },
    PickedSuggestion: ($, { suggestion }) =>
      $.evolve({ highlightedIndex: -1 })
        .emit(AutocompleteEvents.ValueChanged({ value: suggestion }))
        .emit(AutocompleteEvents.Submitted({ value: suggestion }))
  },
  parts: (p, model) => {
    const filtered = filterSuggestions(p.props.suggestions, p.props.value)
    return {
      value: p.props.value,
      filtered,
      highlightedIndex: model.highlightedIndex,
      root: p.part((b) => {
        let next = b
        for (const chord of ["C-n", "C-p", "<down>", "<up>"]) {
          next = next.on(`key:${chord}`, AutocompleteMessage.NavigatedKey({ key: chord }), {
            preventDefault: "always"
          })
        }
        return next
      }),
      input: p.part("input", (b) =>
        b
          .prop("value", p.props.value)
          .prop("placeholder", p.props.placeholder ?? "Type...")
          .on("input", ({ value }) => AutocompleteMessage.Typed({ value }))
          .on("submit", AutocompleteMessage.SubmittedInput())
      ),
      suggestion: (text: string, index: number) => ({
        highlighted: model.highlightedIndex === index,
        text,
        item: p.part((b) =>
          b
            .attr("data-highlighted", model.highlightedIndex === index ? "" : undefined)
            .on("press", AutocompleteMessage.PickedSuggestion({ suggestion: text }), {
              preventDefault: "always"
            })
        )
      })
    }
  }
})
