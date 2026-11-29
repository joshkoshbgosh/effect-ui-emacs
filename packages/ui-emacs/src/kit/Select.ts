/**
 * Dual-mode Emacs-native Select component for `@effect/ui-emacs/kit`.
 *
 * - `mode: "minibuffer"` (default): pressing `RET`/clicking `trigger` runs
 *   `EmacsCommand.completingRead` so the user's real Emacs completion stack
 *   (Vertico, Orderless, Marginalia, Consult, etc.) handles selection.
 * - `mode: "inline"`: opens an inline selectable dropdown list navigated with
 *   `ListNavigation` (`n`/`p`, `C-n`/`C-p`, arrows, `RET`, `C-g`/`q`).
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as EmacsCommand from "../EmacsCommand.ts"
import * as ListNavigation from "./ListNavigation.ts"

export const SelectOption = Schema.Struct({
  value: Schema.String,
  label: Schema.optional(Schema.String),
  disabled: Schema.optional(Schema.Boolean)
})
export type SelectOption = typeof SelectOption.Type

export const SelectProps = Schema.Struct({
  value: Schema.NullOr(Schema.String),
  options: Schema.Array(SelectOption),
  mode: Schema.optional(Schema.Literals(["minibuffer", "inline"])),
  prompt: Schema.optional(Schema.String),
  disabled: Schema.optional(Schema.Boolean)
})
export type SelectProps = typeof SelectProps.Type

export const SelectEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})
export type SelectEvents = typeof SelectEvents.Type

const SelectMessage = UiSchema.TaggedEnum({
  PressedTrigger: {},
  CompletedMinibuffer: { pickedLabel: Schema.Option(Schema.String) },
  NavigatedKey: { key: Schema.String },
  PickedOption: { value: Schema.String },
  ClosedInline: {}
})

const labelOf = (opt: SelectOption): string => opt.label ?? opt.value

/**
 * Headless Emacs Select supporting both native `completing-read` and inline
 * list selection.
 *
 * @since 0.1.0
 */
export const Select = Emacs.component({
  name: "Select",
  props: SelectProps,
  model: Schema.Struct({
    open: Schema.Boolean,
    highlightedIndex: Schema.Number
  }),
  message: SelectMessage,
  events: SelectEvents
}).make({
  init: () => ({ open: false, highlightedIndex: 0 }),
  update: {
    PressedTrigger: ($) => {
      if ($.props.disabled === true) return $.model
      const mode = $.props.mode ?? "minibuffer"
      const available = $.props.options.filter(ListNavigation.available)
      if (mode === "minibuffer") {
        const candidates = available.map(labelOf)
        return $.run(
          EmacsCommand.completingRead(
            {
              prompt: $.props.prompt ?? "Select: ",
              candidates,
              requireMatch: true
            },
            (pickedLabel) => SelectMessage.CompletedMinibuffer({ pickedLabel })
          )
        )
      }
      const nextOpen = !$.model.open
      const currentIdx = available.findIndex((o) => o.value === $.props.value)
      return $.evolve({
        open: nextOpen,
        highlightedIndex: currentIdx >= 0 ? currentIdx : 0
      })
    },
    CompletedMinibuffer: ($, { pickedLabel }) => {
      if (Option.isNone(pickedLabel)) return $.model
      const match = $.props.options.find((o) => labelOf(o) === pickedLabel.value)
      return match === undefined
        ? $.model
        : $.emit(SelectEvents.Changed({ value: match.value }))
    },
    NavigatedKey: ($, { key }) => {
      if (!$.model.open) return $.model
      const available = $.props.options.filter(ListNavigation.available)
      const next = ListNavigation.target(key, {
        at: $.model.highlightedIndex,
        last: available.length - 1,
        orientation: "vertical",
        loop: "wrap"
      })
      return next === undefined ? $.model : $.evolve({ highlightedIndex: next })
    },
    PickedOption: ($, { value }) =>
      $.evolve({ open: false }).emit(SelectEvents.Changed({ value })),
    ClosedInline: ($) => $.evolve({ open: false })
  },
  parts: (p, model) => {
    const selectedOption = p.props.options.find((o) => o.value === p.props.value)
    const selectedLabel = selectedOption !== undefined ? labelOf(selectedOption) : null
    const disabled = p.props.disabled === true
    const available = p.props.options.filter(ListNavigation.available)
    const highlightedOption = available[model.highlightedIndex]

    const root = p.part((b) => b)
    const trigger = p.part((b) =>
      b
        .prop("disabled", disabled)
        .on("press", SelectMessage.PressedTrigger(), { preventDefault: "always" })
    )

    const listPart = p.part((b) => {
      let next = b
      for (const chord of ListNavigation.navigationChords("vertical")) {
        next = next.on(
          `key:${chord}`,
          SelectMessage.NavigatedKey({ key: chord }),
          { preventDefault: "always" }
        )
      }
      next = next
        .on("key:C-g", SelectMessage.ClosedInline(), { preventDefault: "always" })
        .on("key:q", SelectMessage.ClosedInline(), { preventDefault: "always" })
      if (highlightedOption !== undefined) {
        next = next.on(
          "press",
          SelectMessage.PickedOption({ value: highlightedOption.value }),
          { preventDefault: "always" }
        )
      }
      return next
    })

    const list = View.wrapPart(
      listPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        model.open ? (listPart(element) as any) : undefined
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
            .on(
              "press",
              opt.disabled === true
                ? SelectMessage.ClosedInline()
                : SelectMessage.PickedOption({ value: opt.value }),
              { preventDefault: "always" }
            )
        )
      }
    }

    return {
      open: model.open,
      disabled,
      selectedLabel,
      highlightedIndex: model.highlightedIndex,
      options: p.props.options,
      root,
      trigger,
      list,
      option
    }
  }
})
