/**
 * Org-style reorderable SortableList (`M-<up>` / `M-<down>` / `M-p` / `M-n`)
 * emitting `Reordered({ items, from, to })`.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const SortableListProps = Schema.Struct({
  items: Schema.Array(Schema.String),
  disabled: Schema.optional(Schema.Boolean)
})
export type SortableListProps = typeof SortableListProps.Type

export const SortableListEvents = UiSchema.TaggedEnum({
  Reordered: {
    items: Schema.Array(Schema.String),
    from: Schema.Number,
    to: Schema.Number
  }
})
export type SortableListEvents = typeof SortableListEvents.Type

const SortableListMessage = UiSchema.TaggedEnum({
  MovedItem: { index: Schema.Number, delta: Schema.Literals([-1, 1]) }
})

/**
 * Pure helper moving the element at `from` to `to` in `items`.
 *
 * @since 0.1.0
 */
export const arrayMove = <A>(
  items: ReadonlyArray<A>,
  from: number,
  to: number
): ReadonlyArray<A> => {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) {
    return items
  }
  const copy = [...items]
  const [moved] = copy.splice(from, 1)
  copy.splice(to, 0, moved!)
  return copy
}

export const SortableList = Emacs.component({
  name: "SortableList",
  props: SortableListProps,
  model: Schema.Null,
  message: SortableListMessage,
  events: SortableListEvents
}).make({
  init: () => null,
  update: {
    MovedItem: ($, { delta, index }) => {
      if ($.props.disabled === true) return $.model
      const to = index + delta
      if (to < 0 || to >= $.props.items.length) return $.model
      const next = arrayMove($.props.items, index, to)
      return $.emit(
        SortableListEvents.Reordered({ items: next, from: index, to })
      )
    }
  },
  parts: (p) => {
    const disabled = p.props.disabled === true
    return {
      items: p.props.items,
      disabled,
      root: p.part((b) => b.attr("data-sortable", "")),
      item: (id: string, index: number) => ({
        id,
        index,
        canMoveUp: !disabled && index > 0,
        canMoveDown: !disabled && index < p.props.items.length - 1,
        row: p.part((b) =>
          b
            .attr("data-index", String(index))
            .on("key:M-<up>", SortableListMessage.MovedItem({ index, delta: -1 }), {
              preventDefault: "always"
            })
            .on("key:M-p", SortableListMessage.MovedItem({ index, delta: -1 }), {
              preventDefault: "always"
            })
            .on("key:M-<down>", SortableListMessage.MovedItem({ index, delta: 1 }), {
              preventDefault: "always"
            })
            .on("key:M-n", SortableListMessage.MovedItem({ index, delta: 1 }), {
              preventDefault: "always"
            })
        )
      })
    }
  }
})
