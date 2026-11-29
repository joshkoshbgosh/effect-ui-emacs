/**
 * Headless ScrollArea viewport tracking scroll offset (`C-v` / `M-v` / `n` /
 * `p` / `M-<` / `M->`) with an Emacs text scrollbar indicator.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const ScrollAreaProps = Schema.Struct({
  totalLines: Schema.Number,
  viewportLines: Schema.Number
})
export type ScrollAreaProps = typeof ScrollAreaProps.Type

export const ScrollAreaEvents = UiSchema.TaggedEnum({
  Scrolled: { offset: Schema.Number }
})
export type ScrollAreaEvents = typeof ScrollAreaEvents.Type

const ScrollAreaMessage = UiSchema.TaggedEnum({
  ScrollBy: { delta: Schema.Number },
  ScrollTo: { offset: Schema.Number }
})

const maxOffsetOf = (total: number, viewport: number): number =>
  Math.max(0, total - Math.max(1, viewport))

export const ScrollArea = Emacs.component({
  name: "ScrollArea",
  props: ScrollAreaProps,
  model: Schema.Struct({ offset: Schema.Number }),
  message: ScrollAreaMessage,
  events: ScrollAreaEvents
}).make({
  init: () => ({ offset: 0 }),
  update: {
    ScrollBy: ($, { delta }) => {
      const max = maxOffsetOf($.props.totalLines, $.props.viewportLines)
      const next = Math.max(0, Math.min(max, $.model.offset + delta))
      return next === $.model.offset
        ? $.model
        : $.evolve({ offset: next }).emit(ScrollAreaEvents.Scrolled({ offset: next }))
    },
    ScrollTo: ($, { offset }) => {
      const max = maxOffsetOf($.props.totalLines, $.props.viewportLines)
      const next = Math.max(0, Math.min(max, offset))
      return next === $.model.offset
        ? $.model
        : $.evolve({ offset: next }).emit(ScrollAreaEvents.Scrolled({ offset: next }))
    }
  },
  parts: (p, model) => {
    const max = maxOffsetOf(p.props.totalLines, p.props.viewportLines)
    const percent = max === 0 ? 100 : Math.round((model.offset / max) * 100)
    const page = Math.max(1, p.props.viewportLines - 2)
    return {
      offset: model.offset,
      maxOffset: max,
      percent,
      atTop: model.offset <= 0,
      atBottom: model.offset >= max,
      viewport: p.part((b) =>
        b
          .on("key:C-v", ScrollAreaMessage.ScrollBy({ delta: page }), { preventDefault: "always" })
          .on("key:M-v", ScrollAreaMessage.ScrollBy({ delta: -page }), { preventDefault: "always" })
          .on("key:M-<", ScrollAreaMessage.ScrollTo({ offset: 0 }), { preventDefault: "always" })
          .on("key:M->", ScrollAreaMessage.ScrollTo({ offset: max }), { preventDefault: "always" })
      )
    }
  }
})
