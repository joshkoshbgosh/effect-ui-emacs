/**
 * Magit/Org-style foldable section group for `@effect/ui-emacs/kit`.
 *
 * `Accordion` shares which item values are open with every `AccordionItem`
 * inside its `view` closure. Supports `single` or `multiple` open items and
 * emits `Toggled({ value })` whenever a section toggles.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const AccordionProps = Schema.Struct({
  value: Schema.Array(Schema.String),
  multiple: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean),
  keepMounted: Schema.optional(Schema.Boolean)
})
export type AccordionProps = typeof AccordionProps.Type

export const AccordionEvents = UiSchema.TaggedEnum({
  Toggled: { value: Schema.Array(Schema.String) }
})
export type AccordionEvents = typeof AccordionEvents.Type

const AccordionMessage = UiSchema.TaggedEnum({
  RequestedToggleItem: { item: Schema.String }
})

const flag = (on: boolean): string | undefined => (on ? "" : undefined)

/**
 * Shared provider controlling a group of `AccordionItem` sections.
 *
 * @since 0.1.0
 */
export const Accordion = Emacs.component({
  name: "Accordion",
  props: AccordionProps,
  model: Schema.Null,
  message: AccordionMessage,
  events: AccordionEvents,
  shares: {
    value: ({ props }) => ({
      openValues: props.value,
      disabled: props.disabled === true,
      keepMounted: props.keepMounted === true
    }),
    receives: ["RequestedToggleItem"]
  }
}).make({
  init: () => null,
  update: {
    RequestedToggleItem: ($, { item }) => {
      if ($.props.disabled === true) return $.model
      const current = $.props.value
      const isOpen = current.includes(item)
      const multiple = $.props.multiple !== false
      const next = isOpen
        ? current.filter((v) => v !== item)
        : multiple
        ? [...current, item]
        : [item]
      return $.emit(AccordionEvents.Toggled({ value: next }))
    }
  },
  parts: (p) => {
    const disabled = p.props.disabled === true
    const root = p.part((b) =>
      b.attrs({
        "data-disabled": flag(disabled)
      })
    )
    return {
      value: p.props.value,
      disabled,
      multiple: p.props.multiple !== false,
      root
    }
  }
})

export const AccordionItemProps = Schema.Struct({
  value: Schema.String,
  disabled: Schema.optional(Schema.Boolean)
})
export type AccordionItemProps = typeof AccordionItemProps.Type

const AccordionItemMessage = UiSchema.TaggedEnum({
  TriggeredToggle: {}
})

/**
 * One collapsible section inside an `Accordion`.
 *
 * @since 0.1.0
 */
export const AccordionItem = Emacs.component({
  name: "AccordionItem",
  props: AccordionItemProps,
  model: Schema.Null,
  message: AccordionItemMessage,
  reads: { accordion: Accordion }
}).make({
  init: () => null,
  update: {
    TriggeredToggle: ($) =>
      $.props.disabled === true || $.reads.accordion.disabled
        ? $.model
        : $.send(
          Accordion,
          AccordionMessage.RequestedToggleItem({ item: $.props.value })
        )
  },
  parts: (p) => {
    const open = p.reads.accordion.openValues.includes(p.props.value)
    const disabled = p.props.disabled === true || p.reads.accordion.disabled
    const keepMounted = p.reads.accordion.keepMounted
    const indicator = open ? "▾" : "▸"

    const root = p.part((b) =>
      b
        .attrs({
          "data-open": flag(open),
          "data-closed": flag(!open),
          "data-disabled": flag(disabled)
        })
        .on("toggle", AccordionItemMessage.TriggeredToggle(), {
          preventDefault: "always"
        })
    )

    const trigger = p.part((b) =>
      b
        .attrs({
          "data-panel-open": flag(open),
          "data-disabled": flag(disabled)
        })
        .prop("disabled", disabled)
        .on("press", AccordionItemMessage.TriggeredToggle(), {
          preventDefault: "always"
        })
        .on("toggle", AccordionItemMessage.TriggeredToggle(), {
          preventDefault: "always"
        })
    )

    const panelPart = p.part((b) =>
      b
        .attrs({
          "data-open": flag(open),
          "data-closed": flag(!open),
          "data-disabled": flag(disabled)
        })
        .prop("hidden", !open && keepMounted)
    )

    const panel = View.wrapPart(
      panelPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        open || keepMounted ? (panelPart(element) as any) : undefined
    )

    return { open, disabled, indicator, root, trigger, panel }
  }
})
