/**
 * Headless Emacs Tabs primitive for `@effect/ui-emacs/kit`.
 *
 * Works equally well rendered inline in a buffer (`h.row`) or inside Emacs
 * chrome (`h.headerLine` / `h.tabLine`). Supports `RET`/click selection and
 * optional horizontal keyboard cycling (`f`/`b`, `C-f`/`C-b`, arrows).
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as ListNavigation from "./ListNavigation.ts"

export const TabsProps = Schema.Struct({
  value: Schema.String,
  values: Schema.optional(Schema.Array(Schema.String)),
  keepMounted: Schema.optional(Schema.Boolean)
})
export type TabsProps = typeof TabsProps.Type

export const TabsEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})
export type TabsEvents = typeof TabsEvents.Type

const TabsMessage = UiSchema.TaggedEnum({
  RequestedSelect: { value: Schema.String },
  NavigatedKey: { key: Schema.String }
})

const flag = (on: boolean): string | undefined => (on ? "" : undefined)

/**
 * Root Tabs provider managing active tab selection.
 *
 * @since 0.1.0
 */
export const Tabs = Emacs.component({
  name: "Tabs",
  props: TabsProps,
  model: Schema.Null,
  message: TabsMessage,
  events: TabsEvents,
  shares: {
    value: ({ props }) => ({
      active: props.value,
      keepMounted: props.keepMounted === true
    }),
    receives: ["RequestedSelect"]
  }
}).make({
  init: () => null,
  update: {
    RequestedSelect: ($, { value }) =>
      value === $.props.value
        ? $.model
        : $.emit(TabsEvents.Changed({ value })),
    NavigatedKey: ($, { key }) => {
      const list = $.props.values
      if (list === undefined || list.length === 0) return $.model
      const at = list.indexOf($.props.value)
      const nextIdx = ListNavigation.target(key, {
        at,
        last: list.length - 1,
        orientation: "horizontal",
        loop: "wrap"
      })
      if (nextIdx === undefined || nextIdx < 0) return $.model
      const nextVal = list[nextIdx]
      return nextVal === undefined || nextVal === $.props.value
        ? $.model
        : $.emit(TabsEvents.Changed({ value: nextVal }))
    }
  },
  parts: (p) => {
    const root = p.part((b) => b)
    const list = p.part((b) => {
      let next = b
      for (const chord of ListNavigation.navigationChords("horizontal")) {
        next = next.on(
          `key:${chord}`,
          TabsMessage.NavigatedKey({ key: chord }),
          { preventDefault: "always" }
        )
      }
      return next
    })
    return { value: p.props.value, root, list }
  }
})

export const TabProps = Schema.Struct({
  value: Schema.String,
  disabled: Schema.optional(Schema.Boolean)
})
export type TabProps = typeof TabProps.Type

const TabMessage = UiSchema.TaggedEnum({
  Pressed: {}
})

/**
 * Individual selectable tab trigger inside `Tabs`.
 *
 * @since 0.1.0
 */
export const Tab = Emacs.component({
  name: "Tab",
  props: TabProps,
  model: Schema.Null,
  message: TabMessage,
  reads: { tabs: Tabs }
}).make({
  init: () => null,
  update: {
    Pressed: ($) =>
      $.props.disabled === true
        ? $.model
        : $.send(Tabs, TabsMessage.RequestedSelect({ value: $.props.value }))
  },
  parts: (p) => {
    const selected = p.reads.tabs.active === p.props.value
    const disabled = p.props.disabled === true
    const trigger = p.part((b) =>
      b
        .attrs({
          "data-selected": flag(selected),
          "data-disabled": flag(disabled)
        })
        .prop("disabled", disabled)
        .on("press", TabMessage.Pressed(), { preventDefault: "always" })
    )
    return { selected, disabled, trigger }
  }
})

export const TabPanelProps = Schema.Struct({
  value: Schema.String
})
export type TabPanelProps = typeof TabPanelProps.Type

/**
 * Content panel rendered when its `value` matches the parent `Tabs`'s active value.
 *
 * @since 0.1.0
 */
export const TabPanel = Emacs.component({
  name: "TabPanel",
  props: TabPanelProps,
  model: Schema.Null,
  message: Schema.Never,
  reads: { tabs: Tabs }
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => {
    const active = p.reads.tabs.active === p.props.value
    const keepMounted = p.reads.tabs.keepMounted
    const panelPart = p.part((b) =>
      b
        .attrs({ "data-active": flag(active) })
        .prop("hidden", !active && keepMounted)
    )
    const panel = View.wrapPart(
      panelPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        active || keepMounted ? (panelPart(element) as any) : undefined
    )
    return { active, panel }
  }
})
