import * as S from "effect/Schema"
import { linkSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs"
import { randomUUID } from "node:crypto"

import { Kind } from "./Catalog.ts"
export { Kind } from "./Catalog.ts"

export const Controls = S.Struct({
  tabs: S.optionalKey(S.Array(S.Struct({ id: S.String, title: S.String, body: S.String }))),
  flag: S.optionalKey(S.Boolean), text: S.optionalKey(S.String), number: S.optionalKey(S.Number),
  choices: S.optionalKey(S.Array(S.String)), end: S.optionalKey(S.NullOr(S.String)),
  // Answers from the follow-up questions, by component-specific key.
  answers: S.optionalKey(S.Record(S.String, S.String))
})
export type Controls = typeof Controls.Type

export const tabKind = (kind: string) => ["Tabs", "Tab", "TabPanel"].includes(kind)

// Older sketches used titles as selection keys and did not store panel content.
export function panels(label: string, controls: Controls) {
  return controls.tabs ?? [...new Set([label, controls.answers?.other || (label === "Option 2" ? "Option 1" : "Option 2")])]
    .map(title => ({ id: title, title, body: "" }))
}

export interface Item {
  readonly id: string
  readonly kind: typeof Kind.Type
  readonly label: string
  readonly note: string
  readonly controls?: Controls
  readonly placement: "below" | "beside"
  // The placement question answered at creation time, so re-toggling keeps the intent.
  readonly intent?: string
  // Critique flag: user marked this item for removal while keeping it visible for the agent.
  readonly cut?: boolean
  // Optional nested children for grouping containers (section, box, etc.).
  readonly children?: ReadonlyArray<Item>
}

export const Item: S.Codec<Item> = S.Struct({
  id: S.String,
  kind: Kind,
  label: S.String,
  note: S.String,
  controls: S.optionalKey(Controls),
  placement: S.Literals(["below", "beside"]),
  intent: S.optionalKey(S.String),
  cut: S.optionalKey(S.Boolean),
  children: S.optionalKey(S.Array(S.suspend((): S.Codec<Item> => Item)))
})

export const Sketch = S.Struct({
  version: S.Literal(1),
  title: S.optionalKey(S.String),
  summary: S.optionalKey(S.String),
  revision: S.optionalKey(S.Number),
  feedback: S.optionalKey(S.String),
  items: S.Array(Item)
})
export type Sketch = typeof Sketch.Type

// --- Tree helpers (work identically for flat sketches and nested groups) ---

export function allItems(items: ReadonlyArray<Item>): Item[] {
  const out: Item[] = []
  for (const item of items) {
    out.push(item)
    if (item.children?.length) out.push(...allItems(item.children))
  }
  return out
}

export function findItem(items: ReadonlyArray<Item>, id: string): Item | undefined {
  for (const item of items) {
    if (item.id === id) return item
    if (item.children?.length) {
      const found = findItem(item.children, id)
      if (found) return found
    }
  }
  return undefined
}

export function mapItem(items: ReadonlyArray<Item>, id: string, fn: (item: Item) => Item): Item[] {
  return items.map(item => {
    const next = item.id === id ? fn(item) : item
    if (!next.children?.length) return next
    const nextChildren = mapItem(next.children, id, fn)
    return nextChildren.every((c, idx) => c === next.children![idx]) ? next : { ...next, children: nextChildren }
  })
}

export function removeItem(items: ReadonlyArray<Item>, id: string): Item[] {
  const filtered = items.filter(item => item.id !== id).map(item =>
    item.children?.length ? { ...item, children: removeItem(item.children, id) } : item)
  if (filtered.length > 0 && filtered[0].placement === "beside") {
    filtered[0] = { ...filtered[0], placement: "below" }
  }
  return filtered
}

export function reorderItem(items: ReadonlyArray<Item>, id: string, delta: -1 | 1): { items: Item[], moved: boolean } {
  const idx = items.findIndex(i => i.id === id)
  if (idx !== -1) {
    const target = idx + delta
    if (target < 0 || target >= items.length) return { items: [...items], moved: false }
    const copy = [...items]
    const [moved] = copy.splice(idx, 1)
    copy.splice(target, 0, moved)
    if (copy[0].placement === "beside") copy[0] = { ...copy[0], placement: "below" }
    return { items: copy, moved: true }
  }
  let anyMoved = false
  const mapped = items.map(item => {
    if (!item.children?.length || anyMoved) return item
    const res = reorderItem(item.children, id, delta)
    if (res.moved) {
      anyMoved = true
      return { ...item, children: res.items }
    }
    return item
  })
  return { items: mapped, moved: anyMoved }
}

export function togglePlacement(items: ReadonlyArray<Item>, id: string): { items: Item[], moved: boolean } {
  const idx = items.findIndex(i => i.id === id)
  if (idx !== -1) {
    if (idx < 1) return { items: [...items], moved: false }
    const copy = items.map((i, n) => n !== idx ? i :
      { ...i, placement: i.placement === "below" ? "beside" as const : "below" as const })
    return { items: copy, moved: true }
  }
  let anyMoved = false
  const mapped = items.map(item => {
    if (!item.children?.length || anyMoved) return item
    const res = togglePlacement(item.children, id)
    if (res.moved) {
      anyMoved = true
      return { ...item, children: res.items }
    }
    return item
  })
  return { items: mapped, moved: anyMoved }
}

export function canPlaceBeside(items: ReadonlyArray<Item>, id: string): boolean {
  const idx = items.findIndex(i => i.id === id)
  if (idx !== -1) return idx >= 1
  return items.some(item => item.children?.length ? canPlaceBeside(item.children, id) : false)
}

function validateSketch(sketch: Sketch): Sketch {
  const flat = allItems(sketch.items)
  if (new Set(flat.map(i => i.id)).size !== flat.length) {
    throw new Error("Invalid sketch: duplicate item IDs")
  }
  const checkPlacement = (list: ReadonlyArray<Item>) => {
    if (list[0]?.placement === "beside") throw new Error("Invalid sketch layout: first item cannot be beside")
    for (const item of list) if (item.children?.length) checkPlacement(item.children)
  }
  checkPlacement(sketch.items)
  return sketch
}

function contents(path: string): string | null {
  try { return readFileSync(path, "utf8") }
  catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e }
}

function stamp(path: string): string | null {
  try {
    const st = statSync(path)
    return `${st.mtimeMs}:${st.size}`
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null
    throw e
  }
}

export function openSketch(path: string) {
  let previous = contents(path)
  let previousStamp = stamp(path)
  const initial: Sketch = previous === null ? { version: 1, items: [] }
    : validateSketch(S.decodeUnknownSync(Sketch)(JSON.parse(previous)))

  return {
    initial,
    exists: () => stamp(path) !== null,
    diskChanged(): boolean {
      const currentStamp = stamp(path)
      if (currentStamp === previousStamp) return false
      return contents(path) !== previous
    },
    reload(): Sketch | null {
      const raw = contents(path)
      if (raw === null) return null
      const parsed = validateSketch(S.decodeUnknownSync(Sketch)(JSON.parse(raw)))
      previous = raw
      previousStamp = stamp(path)
      return parsed
    },
    save(sketch: Sketch, opts?: { readonly force?: boolean }) {
      if (!opts?.force && contents(path) !== previous) {
        throw new Error("File changed externally; reload (R) or force-save")
      }
      const data = JSON.stringify(sketch, null, 2) + "\n"
      const tmp = `${path}.${randomUUID()}.tmp`
      writeFileSync(tmp, data, { flag: "wx", mode: 0o600 })
      try {
        if (previous === null && contents(path) === null) linkSync(tmp, path)
        else renameSync(tmp, path)
        previous = data
        previousStamp = stamp(path)
      } finally { if (contents(tmp) !== null) unlinkSync(tmp) }
    }
  }
}

export function rows(items: ReadonlyArray<Item>): Item[][] {
  const result: Item[][] = []
  for (const item of items) {
    if (!result.length || item.placement === "below") result.push([])
    result[result.length - 1].push(item)
  }
  return result
}

export function formatBrief(path: string, sketch: Sketch): string {
  const lines: string[] = []
  const rev = sketch.revision !== undefined ? ` (v${sketch.revision})` : ""
  lines.push(`# UI Sketch Feedback: ${sketch.title || path}${rev}`)
  lines.push(`File: \`${path}\``)
  if (sketch.summary) lines.push(`Draft intent: ${sketch.summary}`)
  if (sketch.feedback?.trim()) {
    lines.push("", "## Overall Feedback", sketch.feedback.trim())
  }
  const flat = allItems(sketch.items)
  const cuts = flat.filter(i => i.cut)
  const comments = flat.filter(i => i.note.trim() && !i.cut)
  if (cuts.length) {
    lines.push("", "## Marked to Cut")
    for (const item of cuts) {
      lines.push(`- [CUT] \`${item.id}\` (${item.kind}) "${item.label}"${item.note.trim() ? ` — ${item.note.trim()}` : ""}`)
    }
  }
  if (comments.length) {
    lines.push("", "## Item Comments")
    for (const item of comments) {
      lines.push(`- \`${item.id}\` (${item.kind}) "${item.label}": ${item.note.trim()}`)
    }
  }
  lines.push("", "## Current Layout")
  const walk = (list: ReadonlyArray<Item>, indent: string) => {
    for (const item of list) {
      const flags = [item.placement === "beside" ? "beside" : null, item.cut ? "CUT" : null].filter(Boolean).join(", ")
      lines.push(`${indent}- \`${item.id}\` ${item.kind}: "${item.label}"${flags ? ` [${flags}]` : ""}`)
      if (item.children?.length) walk(item.children, `${indent}  `)
    }
  }
  walk(sketch.items, "")
  return lines.join("\n") + "\n"
}
