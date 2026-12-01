import * as S from "effect/Schema"
import { linkSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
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
export const Item = S.Struct({
  id: S.String, kind: Kind, label: S.String, note: S.String, controls: S.optionalKey(Controls),
  placement: S.Literals(["below", "beside"]),
  // The placement question answered at creation time, so re-toggling keeps the intent.
  intent: S.optionalKey(S.String)
})
export type Item = typeof Item.Type
export const Sketch = S.Struct({ version: S.Literal(1), items: S.Array(Item) })
export type Sketch = typeof Sketch.Type

function contents(path: string) {
  try { return readFileSync(path, "utf8") }
  catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e }
}

export function openSketch(path: string) {
  let previous = contents(path)
  const initial: Sketch = previous === null ? { version: 1, items: [] }
    : S.decodeUnknownSync(Sketch)(JSON.parse(previous))
  if (new Set(initial.items.map(i => i.id)).size !== initial.items.length ||
      initial.items[0]?.placement === "beside") throw new Error("Invalid sketch layout or duplicate IDs")
  return { initial, save(sketch: Sketch) {
    if (contents(path) !== previous) throw new Error("File changed externally; not overwritten")
    const data = JSON.stringify(sketch, null, 2) + "\n"
    const tmp = `${path}.${randomUUID()}.tmp`
    writeFileSync(tmp, data, { flag: "wx", mode: 0o600 })
    try {
      if (previous === null) linkSync(tmp, path)
      else renameSync(tmp, path)
      previous = data
    } finally { if (contents(tmp) !== null) unlinkSync(tmp) }
  } }
}

export function rows(items: Sketch["items"]) {
  const result: Item[][] = []
  for (const item of items) {
    if (!result.length || item.placement === "below") result.push([])
    result[result.length - 1].push(item)
  }
  return result
}
