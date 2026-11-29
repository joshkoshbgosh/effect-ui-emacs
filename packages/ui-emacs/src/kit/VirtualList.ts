/**
 * Windowed virtual list helper for large datasets in Emacs buffers.
 *
 * Keeps Emacs marker counts tiny (O(windowSize)) even for 50,000+ rows by
 * materializing only `[startIndex, endIndex)` plus optional summary rows
 * above/below the active slice.
 *
 * @since 0.1.0
 */
import type * as View from "@effect/ui/View"
import type * as Emacs from "../Emacs.ts"

export interface VirtualWindow {
  readonly startIndex: number
  readonly endIndex: number
  readonly hiddenBefore: number
  readonly hiddenAfter: number
}

/**
 * Computes the visible slice `[startIndex, endIndex)` for `totalCount` items
 * given a `scrollOffset` (first visible row), `viewportSize` (rows), and
 * `overscan`.
 *
 * @since 0.1.0
 */
export const computeWindow = (options: {
  readonly totalCount: number
  readonly scrollOffset: number
  readonly viewportSize: number
  readonly overscan?: number | undefined
}): VirtualWindow => {
  const total = Math.max(0, options.totalCount)
  if (total === 0) {
    return { startIndex: 0, endIndex: 0, hiddenBefore: 0, hiddenAfter: 0 }
  }
  const overscan = Math.max(0, options.overscan ?? 5)
  const clampedOffset = Math.max(0, Math.min(options.scrollOffset, total - 1))
  const startIndex = Math.max(0, clampedOffset - overscan)
  const endIndex = Math.min(total, clampedOffset + Math.max(1, options.viewportSize) + overscan)
  return {
    startIndex,
    endIndex,
    hiddenBefore: startIndex,
    hiddenAfter: total - endIndex
  }
}

/**
 * Pure view helper rendering only the visible window of `items` into an Emacs
 * `h.col` container with optional dimmed overflow indicators.
 *
 * @since 0.1.0
 */
export const renderWindow = <A, Msg, R = never>(
  h: Emacs.H<Msg>,
  options: {
    readonly items: ReadonlyArray<A>
    readonly scrollOffset: number
    readonly viewportSize: number
    readonly overscan?: number | undefined
    readonly renderItem: (item: A, index: number) => View.Input<Msg, R>
    readonly renderOverflow?: ((count: number, position: "before" | "after") => View.Input<Msg, R>) | undefined
  }
) => {
  const win = computeWindow({
    totalCount: options.items.length,
    scrollOffset: options.scrollOffset,
    viewportSize: options.viewportSize,
    overscan: options.overscan
  })

  const defaultOverflow = (count: number, pos: "before" | "after") =>
    h.row
      .key(`__overflow_${pos}`)
      .face("shadow")
      .children(
        pos === "before" ? `↑ ${count} more above` : `↓ ${count} more below`
      )

  const beforeNode = win.hiddenBefore > 0
    ? (options.renderOverflow ?? defaultOverflow)(win.hiddenBefore, "before")
    : null
  const afterNode = win.hiddenAfter > 0
    ? (options.renderOverflow ?? defaultOverflow)(win.hiddenAfter, "after")
    : null

  const visibleNodes: Array<View.Input<Msg, R>> = []
  for (let i = win.startIndex; i < win.endIndex; i++) {
    visibleNodes.push(options.renderItem(options.items[i]!, i))
  }

  return h.col.children(beforeNode, ...visibleNodes, afterNode)
}
