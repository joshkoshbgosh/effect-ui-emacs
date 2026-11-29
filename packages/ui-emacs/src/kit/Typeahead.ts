/**
 * Incremental prefix typeahead matching for Emacs menus, lists, and selects.
 *
 * @since 0.1.0
 */

/**
 * Finds the index of the first item (starting after `fromIndex` and wrapping)
 * whose label starts with `query` (case-insensitive), or `-1` if none match.
 *
 * @since 0.1.0
 */
export const findMatch = (
  labels: ReadonlyArray<string>,
  query: string,
  fromIndex = -1
): number => {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0 || labels.length === 0) return -1
  const count = labels.length
  const start = ((fromIndex + 1) % count + count) % count
  for (let offset = 0; offset < count; offset++) {
    const idx = (start + offset) % count
    const label = labels[idx]
    if (label !== undefined && label.toLowerCase().startsWith(needle)) {
      return idx
    }
  }
  return -1
}
