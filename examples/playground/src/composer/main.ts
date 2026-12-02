import * as Command from "@effect/ui/Command"
import * as Sub from "@effect/ui/Subscription"
import * as UiSchema from "@effect/ui/UiSchema"
import type * as View from "@effect/ui/View"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as Bridge from "@effect/ui-emacs/EmacsBridge"
import * as Input from "@effect/ui-emacs/EmacsCommand"
import * as Host from "@effect/ui-emacs/EmacsHost"
import * as EmacsSub from "@effect/ui-emacs/EmacsSubscription"
import { Components as C, Layout as L, Theme } from "@effect/ui-emacs/tui"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"
import { randomUUID } from "node:crypto"
import { basename } from "node:path"
import {
  Controls, Sketch, openSketch, rows, panels, tabKind,
  allItems, findItem, mapItem, removeItem, reorderItem, togglePlacement, canPlaceBeside, formatBrief,
  type Item
} from "./Sketch.ts"
import { candidate, entries, findEntry, flow, isKit } from "./Catalog.ts"
import { detail } from "./Detail.ts"
import { Specimen } from "./KitView.ts"
import { AsciiPreview, isAscii } from "./Ascii.ts"
import * as Flow from "./Flow.ts"

const path = process.argv[2]
const file = openSketch(path)

const PaletteSchema = S.Struct({
  bg: S.optionalKey(S.NullOr(S.String)),
  fg: S.optionalKey(S.NullOr(S.String)),
  bgAlt: S.optionalKey(S.NullOr(S.String)),
  bgElevated: S.optionalKey(S.NullOr(S.String)),
  bgActive: S.optionalKey(S.NullOr(S.String)),
  border: S.optionalKey(S.NullOr(S.String)),
  fgMuted: S.optionalKey(S.NullOr(S.String)),
  accent: S.optionalKey(S.NullOr(S.String)),
  accentAlt: S.optionalKey(S.NullOr(S.String)),
  link: S.optionalKey(S.NullOr(S.String)),
  purple: S.optionalKey(S.NullOr(S.String)),
  success: S.optionalKey(S.NullOr(S.String)),
  warning: S.optionalKey(S.NullOr(S.String)),
  error: S.optionalKey(S.NullOr(S.String)),
  modeLineBg: S.optionalKey(S.NullOr(S.String)),
  modeLineFg: S.optionalKey(S.NullOr(S.String))
})

const Msg = UiSchema.TaggedEnum({
  Resize: { cols: S.Number, rows: S.Number },
  ThemeUpdated: { palette: S.NullOr(PaletteSchema) },
  Palette: {},
  Picked: { choice: S.Option(S.String) },
  // One native prompt per step; the answer or C-g comes back here.
  Answered: { value: S.Option(S.String) },
  Undo: {},
  Select: { id: S.String },
  Rename: { id: S.String },
  Note: { id: S.String },
  ToggleCut: { id: S.String },
  Delete: { id: S.String },
  Reorder: { id: S.String, delta: S.Literals([-1, 1]) },
  Feedback: {},
  TabSettings: { id: S.String, add: S.Boolean },
  Configure: { id: S.String },
  FieldPicked: { id: S.String, field: S.Option(S.String) },
  Move: { id: S.String },
  Save: {},
  Saved: { ok: S.Boolean, text: S.String },
  CopyBrief: {},
  OpenSketch: {},
  Reload: {},
  DiskTick: {},
  DismissNotice: {},
  Status: { text: S.String },
  Control: { id: S.String, patch: Controls }
})

const SnapshotSchema = S.Struct({ sketch: Sketch, last: S.String })
const Model = S.Struct({
  cols: S.Number,
  rows: S.Number,
  palette: S.NullOr(PaletteSchema),
  sketch: Sketch,
  last: S.String,
  status: S.String,
  dirty: S.Boolean,
  diskNotice: S.NullOr(S.String),
  history: S.Array(SnapshotSchema),
  job: S.NullOr(Flow.Job)
})
type Model = typeof Model.Type

const Save = Command.make(
  "SaveSketch",
  { args: { sketch: Sketch, force: S.Boolean } },
  ({ sketch, force }) =>
    Effect.sync(() => {
      try {
        file.save(sketch, { force })
        return Msg.Saved({ ok: true, text: "Saved" })
      } catch (e) {
        return Msg.Saved({ ok: false, text: `Save failed: ${String(e)}` })
      }
    })
)

const CopyBriefCmd = Command.make(
  "CopyBrief",
  { args: { sketch: Sketch, force: S.Boolean } },
  ({ sketch, force }) =>
    Emacs.Host.use((host) =>
      Effect.gen(function* () {
        let saved = false
        try {
          file.save(sketch, { force })
          saved = true
        } catch {
          saved = false
        }
        const text = formatBrief(path, sketch)
        const copied = yield* host.call("composer/copy-brief", { text, path }).pipe(
          Effect.as(true),
          Effect.catch(() => Effect.succeed(false))
        )
        if (saved && copied) return Msg.Saved({ ok: true, text: "Saved & copied feedback brief" })
        if (copied) return Msg.Status({ text: "Copied feedback brief (not saved)" })
        if (saved) return Msg.Saved({ ok: true, text: "Saved (brief ready in file)" })
        return Msg.Status({ text: "Could not save or copy brief" })
      })
    )
)

const OpenSketchResult = S.Struct({
  ok: S.Boolean,
  cancelled: S.optionalKey(S.Boolean),
  path: S.optionalKey(S.String),
  error: S.optionalKey(S.String)
})

const OpenSketchCmd = Command.make(
  "OpenSketch",
  { args: { currentPath: S.String } },
  ({ currentPath }) =>
    Emacs.Host.use((host) =>
      host.call("composer/open-sketch", { currentPath }).pipe(
        Effect.map((raw) => {
          const decoded = S.decodeUnknownOption(OpenSketchResult)(raw)
          if (Option.isNone(decoded)) {
            return Msg.Status({ text: "Could not switch sketch" })
          }
          const res = decoded.value
          if (res.ok) {
            const name = res.path ? basename(res.path) : "sketch"
            return Msg.Status({ text: `Opening ${name}…` })
          }
          if (res.cancelled) {
            return Msg.Status({ text: "Switch cancelled" })
          }
          return Msg.Status({ text: res.error ?? "Could not switch sketch" })
        }),
        Effect.catch((err) =>
          Effect.succeed(Msg.Status({ text: `Open sketch failed: ${String(err)}` }))
        )
      )
    )
)

function picker() {
  return Input.completingRead(
    {
      prompt: "Composer · component: ",
      candidates: entries.map(candidate),
      descriptions: entries.map(detail),
      requireMatch: true
    },
    choice => Msg.Picked({ choice })
  )
}

// One step as a real Emacs prompt. The answer routes back through `Answered`,
// so the wizard stays one native minibuffer prompt at a time.
function ask(job: Flow.Job) {
  const q: Flow.Step["question"] = Flow.current(job)!.question
  const answer = (value: Option.Option<string>) => Msg.Answered({ value })
  switch (q.kind) {
    case "text":
      return q.initial === undefined
        ? Input.readString({ prompt: q.prompt }, answer)
        : Input.readString({ prompt: q.prompt, initialInput: q.initial }, answer)
    case "choice": {
      const candidates = q.options ?? []
      return Input.completingRead(
        {
          prompt: `Composer · ${q.prompt}`,
          candidates,
          descriptions: candidates.map(() => q.notes ?? ""),
          requireMatch: q.requireMatch !== false,
          ...(q.initial !== undefined ? { defaultValue: q.initial } : {})
        },
        answer
      )
    }
    case "confirm":
      return Input.yOrNP({ prompt: q.prompt }, value =>
        answer(Option.map(value, yes => (yes ? "Yes" : "No")))
      )
  }
}

function begin(job: Flow.Job): { job: Flow.Job, status: string } {
  return { job, status: "Composing…" }
}

// Apply the answers once the last prompt has resolved. `undefined` means the
// answer left the sketch unchanged (for example a blank label).
function commit(model: Model, job: Flow.Job): Snapshot | undefined {
  if (job.scenario === "feedback") {
    const value = (job.answers.feedback ?? "").trim()
    if ((model.sketch.feedback ?? "") === value) return undefined
    const nextSketch: Sketch = value
      ? { ...model.sketch, feedback: value }
      : (({ feedback: _drop, ...rest }) => rest)(model.sketch)
    return { last: model.last, sketch: nextSketch }
  }
  if (job.scenario === "setting") {
    const item = findItem(model.sketch.items, job.id ?? "")
    if (!item) return undefined
    const key = job.steps[0]!.key
    const answers = { ...item.controls?.answers, ...job.answers }
    const patch = clean(Flow.controls({ [key]: answers[key]!, label: item.label }, item.kind))
    const controls = { ...item.controls, ...patch, answers }
    if (key === "options") {
      const available = new Set(answers[key]!.split(",").map(s => s.trim()))
      if (controls.text && !available.has(controls.text)) controls.text = ""
      if (controls.choices) controls.choices = controls.choices.filter(s => available.has(s))
    }
    const note = (item.kind === "link" && key === "where") || (item.kind === "button" && key === "summary")
      ? answers[key]!
      : item.note
    return {
      last: item.id,
      sketch: { ...model.sketch, items: mapItem(model.sketch.items, item.id, i => ({ ...i, controls, note })) }
    }
  }
  if (job.scenario === "note" || job.scenario === "label") {
    const item = findItem(model.sketch.items, job.id ?? "")
    const value = job.answers[job.scenario] ?? ""
    if (!item || (job.scenario === "label" && !value.trim())) return undefined
    if (item[job.scenario] === value) return undefined
    return {
      last: item.id,
      sketch: { ...model.sketch, items: mapItem(model.sketch.items, item.id, i => ({ ...i, [job.scenario]: value })) }
    }
  }
  const tab = tabKind(job.kind)
    ? { id: job.tabId ?? randomUUID(), title: job.answers.title!.trim(), body: job.answers.body || "" }
    : null
  if (job.id && tab) {
    return {
      last: job.id,
      sketch: {
        ...model.sketch,
        items: mapItem(model.sketch.items, job.id, i => {
          const tabs = panels(i.label, i.controls ?? {})
          return {
            ...i,
            controls: {
              ...i.controls,
              text: tab.id,
              tabs: job.scenario === "addTab"
                ? [...tabs, tab]
                : tabs.map(t => t.id === tab.id ? tab : t)
            }
          }
        })
      }
    }
  }
  const item: Item = {
    id: randomUUID(),
    kind: job.kind,
    label: job.answers.label?.trim() || job.kind,
    placement: "below",
    controls: tab ? { tabs: [tab], text: tab.id } : clean(Flow.controls(job.answers, job.kind)),
    note: (job.kind === "button" ? job.answers.summary : job.kind === "link" ? job.answers.where : "") || ""
  }
  return { last: item.id, sketch: { ...model.sketch, items: [...model.sketch.items, item] } }
}

const Composer = Emacs.component({ name: "Composer", model: Model, message: Msg }).make({
  init: $ => {
    const initial = $.set({
      cols: 120,
      rows: 36,
      palette: null,
      sketch: file.initial,
      last: file.initial.items.at(-1)?.id ?? "",
      status: file.initial.revision !== undefined ? `Ready · v${file.initial.revision}` : "Ready",
      dirty: false,
      diskNotice: null,
      history: [],
      job: null
    })
    // Empty sketches open on the picker; agent-drafted / saved sketches land straight on the canvas.
    return file.initial.items.length ? initial : initial.run(picker())
  },
  subscriptions: () => [
    EmacsSub.onResize(({ cols, rows }) => Msg.Resize({ cols, rows })),
    EmacsSub.onThemeChange(({ palette }) =>
      Msg.ThemeUpdated({ palette: (palette ?? null) as typeof Model.Type["palette"] })
    ),
    Sub.make(
      "sketch-watch",
      Stream.tick("350 millis").pipe(Stream.drop(1), Stream.map(() => Msg.DiskTick()))
    )
  ],
  update: {
    Resize: ($, { cols, rows }) => $.evolve({ cols: Math.max(60, cols), rows: Math.max(20, rows) }),
    ThemeUpdated: ($, { palette }) => $.evolve({ palette }),
    Select: ($, { id }) => $.evolve({ last: id }),
    Control: ($, { id, patch }) => $.evolve({
      last: id,
      dirty: true,
      status: "Unsaved",
      history: checkpoint($.model),
      sketch: (s: Sketch) => ({
        ...s,
        items: mapItem(s.items, id, i => ({ ...i, controls: { ...i.controls, ...patch } }))
      })
    }),
    Palette: $ => $.run(picker()),
    Picked: ($, { choice }) => {
      if (Option.isNone(choice)) return $.model
      const entry = findEntry(choice.value)
      if (!entry) return $.evolve({ status: `Unknown component: ${choice.value}` })
      const job = Flow.startJob(entry)
      return $.evolve(begin(job)).run(ask(job))
    },
    Answered: ($, { value }) => {
      const job = $.model.job
      if (!job) return $.model
      if (Option.isNone(value)) return $.evolve({ job: null, status: "Cancelled · C-g" })
      const key = Flow.current(job)?.key
      if ((key === "title" && !value.value.trim()) || (key === "options" && !value.value.split(",").some(s => s.trim())))
        return $.evolve({ status: "Enter a name, or C-g to cancel" }).run(ask(job))
      const after = Flow.advance(job, value.value)
      if (!Flow.finished(after)) return $.evolve(begin(after)).run(ask(after))
      const result = commit($.model, after)
      if (!result) return $.evolve({ job: null, status: "Unchanged" })
      return $.evolve({ ...result, job: null, dirty: true, status: "Unsaved", history: checkpoint($.model) })
    },
    Configure: ($, { id }) => {
      const item = findItem($.model.sketch.items, id)
      if (!item) return $.model
      const fields = flow(findEntry(item.kind)!)
      return $.run(Input.completingRead(
        {
          prompt: "Composer · edit setting: ",
          candidates: fields.map(f => f.key),
          descriptions: fields.map(f => f.question.notes),
          requireMatch: true
        },
        field => Msg.FieldPicked({ id, field })
      ))
    },
    FieldPicked: ($, { id, field }) => {
      const item = findItem($.model.sketch.items, id)
      if (!item || Option.isNone(field)) return $.model
      const step = flow(findEntry(item.kind)!).find(s => s.key === field.value)
      if (!step) return $.model
      const prior = item.controls?.answers?.[step.key]
      const job: Flow.Job = {
        scenario: "setting",
        id,
        kind: item.kind,
        at: 0,
        answers: {},
        steps: [{ ...step, question: { ...step.question, ...(prior !== undefined ? { initial: prior } : {}) } }]
      }
      return $.evolve(begin(job)).run(ask(job))
    },
    TabSettings: ($, { id, add }) => {
      const item = findItem($.model.sketch.items, id)
      if (!item || !tabKind(item.kind)) return $.model
      const tabs = panels(item.label, item.controls ?? {})
      const job = Flow.tabJob(item.kind, id, add ? undefined : tabs.find(t => t.id === item.controls?.text) ?? tabs[0])
      return $.evolve(begin(job)).run(ask(job))
    },
    Rename: ($, { id }) => {
      const item = findItem($.model.sketch.items, id)
      if (!item) return $.model
      const job = Flow.editJob(item, "label")
      return $.evolve(begin(job)).run(ask(job))
    },
    Note: ($, { id }) => {
      const item = findItem($.model.sketch.items, id)
      if (!item) return $.model
      const job = Flow.editJob(item, "note")
      return $.evolve(begin(job)).run(ask(job))
    },
    ToggleCut: ($, { id }) => {
      const item = findItem($.model.sketch.items, id)
      if (!item) return $.model
      const nextCut = !item.cut
      return $.evolve({
        last: id,
        dirty: true,
        status: nextCut ? `Marked "${item.label}" to cut · save to keep` : `Kept "${item.label}" · save to keep`,
        history: checkpoint($.model),
        sketch: (s: Sketch) => ({
          ...s,
          items: mapItem(s.items, id, i => {
            if (nextCut) return { ...i, cut: true }
            const { cut: _drop, ...rest } = i
            return rest
          })
        })
      })
    },
    Delete: ($, { id }) => {
      const flat = allItems($.model.sketch.items)
      const idx = flat.findIndex(i => i.id === id)
      if (idx === -1) return $.model
      const nextItems = removeItem($.model.sketch.items, id)
      const remaining = allItems(nextItems)
      const nextLast = remaining[Math.min(idx, remaining.length - 1)]?.id ?? ""
      return $.evolve({
        last: nextLast,
        dirty: true,
        status: "Deleted · C-x u to undo",
        history: checkpoint($.model),
        sketch: (s: Sketch) => ({ ...s, items: nextItems })
      })
    },
    Reorder: ($, { id, delta }) => {
      const res = reorderItem($.model.sketch.items, id, delta)
      if (!res.moved) return $.evolve({ status: delta < 0 ? "Already first in group" : "Already last in group" })
      return $.evolve({
        last: id,
        dirty: true,
        status: "Unsaved",
        history: checkpoint($.model),
        sketch: (s: Sketch) => ({ ...s, items: res.items })
      })
    },
    Feedback: $ => {
      const job = Flow.feedbackJob($.model.sketch.feedback ?? "")
      return $.evolve(begin(job)).run(ask(job))
    },
    Undo: $ => {
      const previous = $.model.history.at(-1)
      return previous
        ? $.evolve({ ...previous, dirty: true, history: h => h.slice(0, -1), status: "Undone · save to keep" })
        : $.evolve({ status: "No earlier edit in this session" })
    },
    Move: ($, { id }) => {
      const res = togglePlacement($.model.sketch.items, id)
      if (!res.moved) return $.evolve({ status: "Nothing before this item to place it beside" })
      return $.evolve({
        sketch: (s: Sketch) => ({ ...s, items: res.items }),
        last: id,
        dirty: true,
        status: "Unsaved",
        history: checkpoint($.model)
      })
    },
    Save: $ => $.run(Save.make({ sketch: $.model.sketch, force: $.model.diskNotice !== null })),
    Saved: ($, { ok, text }) => ok
      ? $.evolve({ dirty: false, diskNotice: null, status: text })
      : $.evolve({ status: text }),
    CopyBrief: $ => $.run(CopyBriefCmd.make({ sketch: $.model.sketch, force: $.model.diskNotice !== null })),
    OpenSketch: $ =>
      $.model.dirty
        ? $.evolve({ status: "Unsaved edits — save (C-x C-s) before switching sketches" })
        : $.run(OpenSketchCmd.make({ currentPath: path })),
    Reload: $ => {
      try {
        const next = file.reload()
        if (!next) return $.evolve({ status: "No saved file on disk yet" })
        const keepLast = findItem(next.items, $.model.last) ? $.model.last : (next.items[0]?.id ?? "")
        return $.evolve({
          sketch: next,
          last: keepLast,
          dirty: false,
          diskNotice: null,
          history: checkpoint($.model),
          status: next.revision !== undefined ? `Reloaded v${next.revision}` : "Reloaded from disk"
        })
      } catch (e) {
        return $.evolve({ status: `Reload failed: ${String(e)}` })
      }
    },
    DiskTick: $ => {
      if ($.model.job !== null) return $.model
      if (!file.diskChanged()) return $.model
      if ($.model.dirty) {
        const msg = "Sketch updated on disk — press R to reload latest or Save to overwrite"
        return $.model.diskNotice === msg ? $.model : $.evolve({ diskNotice: msg })
      }
      try {
        const next = file.reload()
        if (!next) return $.model
        const keepLast = findItem(next.items, $.model.last) ? $.model.last : (next.items[0]?.id ?? "")
        return $.evolve({
          sketch: next,
          last: keepLast,
          dirty: false,
          diskNotice: null,
          status: next.revision !== undefined ? `Synced v${next.revision} from disk` : "Synced from disk"
        })
      } catch {
        // Ignore transient parse errors while an external writer is mid-flush.
        return $.model
      }
    },
    DismissNotice: $ => $.evolve({ diskNotice: null }),
    Status: ($, { text }) => $.evolve({ status: text })
  },
  view: (h, model) => {
    const theme = Theme.fromPalette(model.palette)
    const selected = findItem(model.sketch.items, model.last)
    const flat = allItems(model.sketch.items)
    const cutCount = flat.filter(i => i.cut).length
    const commentCount = flat.filter(i => i.note.trim()).length

    const noteBg = Theme.mix(theme.canvas, theme.purple, theme.isDark ? 0.15 : 0.11)
    const feedbackBg = Theme.mix(theme.canvas, theme.warning, theme.isDark ? 0.15 : 0.11)
    const noticeBg = Theme.mix(theme.canvas, theme.warning, theme.isDark ? 0.16 : 0.12)
    const usableW = Math.max(44, model.cols - 8)
    const ruleWidth = Math.max(44, Math.min(usableW, 96))

    type ActionTone = "neutral" | "accent" | "success" | "warning" | "danger"
    const actionFace = (tone: ActionTone = "neutral"): Emacs.FaceAttrs => {
      const base = tone === "accent"
        ? theme.faces.pillAccent
        : tone === "success"
          ? theme.faces.pillSuccess
          : tone === "warning"
            ? theme.faces.pillWarning
            : tone === "danger"
              ? theme.faces.pillDanger
              : theme.faces.pill
      return { ...base, underline: false }
    }
    const action = (
      title: string,
      message: typeof Msg.Type,
      hint: string,
      tone: ActionTone = "neutral"
    ) =>
      h.span
        .face(actionFace(tone))
        .on("press", message)
        .helpEcho(hint)
        .children(`[${title}]`)

    const itemKeys = (id: string) => ({
      c: Msg.Note({ id }),
      i: Msg.Note({ id }),
      x: Msg.ToggleCut({ id }),
      D: Msg.Delete({ id }),
      "[": Msg.Reorder({ id, delta: -1 }),
      "]": Msg.Reorder({ id, delta: 1 }),
      "M-<up>": Msg.Reorder({ id, delta: -1 }),
      "M-<down>": Msg.Reorder({ id, delta: 1 }),
      m: Msg.Move({ id }),
      RET: Msg.Rename({ id })
    })

    const sketchTitle = model.sketch.title || basename(path)
    const revTag = model.sketch.revision !== undefined ? `v${model.sketch.revision}` : undefined
    const headerBadges = [
      commentCount ? `${commentCount} note${commentCount === 1 ? "" : "s"}` : "",
      cutCount ? `${cutCount} cut` : "",
      model.dirty ? "● unsaved" : ""
    ].filter(Boolean)
    const headerRight = headerBadges.length > 0
      ? headerBadges.join(" · ")
      : `${flat.length} item${flat.length === 1 ? "" : "s"}`

    const header = C.headerChrome(h, {
      brand: "UI COMPOSER",
      tabs: [
        {
          id: "sketch",
          label: revTag ? `${sketchTitle} · ${revTag}` : sketchTitle,
          active: true,
          onPress: Msg.Feedback()
        }
      ],
      rightStatus: headerRight,
      theme
    })

    const footerHints = usableW < 108
      ? [
          { key: "a", label: "add" },
          { key: "c", label: "comment" },
          { key: "x", label: "cut" },
          { key: "[/]", label: "move" },
          { key: "G", label: "overall" },
          { key: "W", label: "brief" },
          { key: "C-x C-s", label: "save" }
        ]
      : [
          { key: "a", label: "add" },
          { key: "c", label: "comment" },
          { key: "x", label: "cut" },
          { key: "[/]", label: "reorder" },
          { key: "m", label: "beside" },
          { key: "G", label: "overall" },
          { key: "W", label: "copy brief" },
          { key: "C-x C-s", label: "save" }
        ]

    const footer = C.modeLineChrome(h, {
      hints: footerHints,
      rightText: usableW >= 120 ? L.truncateText(model.status, Math.max(12, usableW - 102)) : undefined,
      theme
    })

    const renderLeaf = (item: Item, prefix: string) => {
      const set = (patch: Flow.Patch) => Msg.Control({ id: item.id, patch: clean(patch) })
      const isSel = item.id === model.last
      const content = isAscii(item.kind)
        ? AsciiPreview(h, {
            key: item.id,
            props: { kind: item.kind, label: item.label, paused: item.controls?.flag ?? false },
            onEmit: { Motion: ({ paused }) => set({ flag: paused }) }
          })
        : isKit(item.kind)
          ? Specimen(h, {
              key: item.id,
              props: {
                kind: item.kind,
                label: item.label,
                controls: item.controls ?? {},
                prefix,
                maxWidth: usableW,
                palette: model.palette
              },
              onEmit: { Changed: ({ patch }) => set(patch) }
            })
          : nativeView(h, item, set, theme)

      const leafFace: Emacs.FaceAttrs | undefined = item.cut
        ? { foreground: theme.fgSubtle, strikeThrough: true }
        : isSel
          ? { background: theme.cardActiveBg }
          : undefined

      return h.span.key(item.id).keymap(itemKeys(item.id)).children(
        item.cut && h.span.face({ ...theme.faces.pillDanger, underline: false }).children("[CUT] "),
        isKit(item.kind) && h.span
          .face({ foreground: theme.fgMuted, underline: false })
          .on("press", Msg.Select({ id: item.id }))
          .helpEcho("Select this component")
          .children(`${item.kind} › `),
        h.span.on("press", Msg.Select({ id: item.id })).keymap(itemKeys(item.id))
          .face(leafFace)
          .children(content)
      )
    }

    const approxCellWidth = (item: Item): number => {
      const cutW = item.cut ? 6 : 0
      const kitW = isKit(item.kind) ? item.kind.length + 3 : 0
      return cutW + kitW + item.label.length + 4
    }

    const renderItems = (list: ReadonlyArray<Item>, prefix: string): Array<View.Input<typeof Msg.Type, never>> => {
      const out: Array<View.Input<typeof Msg.Type, never>> = []
      const grouped = rows(list)
      for (let gIdx = 0; gIdx < grouped.length; gIdx++) {
        const group = grouped[gIdx]!
        // Grouped container (item with children) renders as a visual card/section block.
        if (group.length === 1 && group[0].children?.length) {
          const box = group[0]
          const isSel = box.id === model.last
          const frameFace = isSel ? theme.faces.borderFocus : theme.faces.border
          const frameW = Math.max(28, ruleWidth - prefix.length)
          const titleLen = (box.cut ? 6 : 0) + box.label.length
          const tailFill = Math.max(2, frameW - titleLen - 5)
          out.push(
            h.row.key(`grp-hdr-${box.id}`).keymap(itemKeys(box.id)).children(
              prefix && h.span.face(theme.faces.border).children(prefix),
              h.span.face(frameFace).children("┌─ "),
              box.cut && h.span.face({ ...theme.faces.pillDanger, underline: false }).children("[CUT] "),
              h.span
                .face(
                  box.cut
                    ? { foreground: theme.fgSubtle, strikeThrough: true, underline: false }
                    : isSel
                      ? { foreground: theme.accent, background: theme.cardActiveBg, weight: "bold", underline: false }
                      : { foreground: theme.fg, weight: "bold", underline: false }
                )
                .on("press", Msg.Select({ id: box.id }))
                .helpEcho("Select group (c comment · x cut · D delete)")
                .children(box.label),
              h.span.face(frameFace).children(` ${"─".repeat(tailFill)}`)
            )
          )
          if (box.note.trim()) {
            const notePrefix = `${prefix}│ `
            const noteLines = L.wrapText(`${box.label} — ${box.note}`, Math.max(28, usableW - notePrefix.length - 3))
            noteLines.forEach((line, idx) => {
              out.push(
                h.row.key(`note-${box.id}-${idx}`).keymap(itemKeys(box.id)).children(
                  h.span.face(theme.faces.border).children(notePrefix),
                  h.span.face({ foreground: theme.purple, background: noteBg, weight: "bold" }).children(idx === 0 ? "↳ " : "  "),
                  h.span.face({ foreground: theme.fg, background: noteBg, slant: "italic" }).children(line)
                )
              )
            })
          }
          out.push(...renderItems(box.children!, `${prefix}│ `))
          out.push(
            h.row.key(`grp-end-${box.id}`).face(frameFace).children(`${prefix}└${"─".repeat(Math.max(4, frameW - 2))}`)
          )
          if (prefix === "" && gIdx < grouped.length - 1) {
            out.push(h.row.key(`grp-gap-${box.id}`).children(""))
          }
          continue
        }

        // Auto-wrap wide `beside` rows cleanly onto sub-rows without breaking mid-button.
        const rowBudget = Math.max(36, usableW - prefix.length)
        const subRows: Item[][] = [[]]
        let curW = 0
        for (const item of group) {
          const w = approxCellWidth(item)
          const sep = subRows[subRows.length - 1]!.length > 0 ? 3 : 0
          if (subRows[subRows.length - 1]!.length > 0 && curW + sep + w > rowBudget) {
            subRows.push([item])
            curW = w
          } else {
            subRows[subRows.length - 1]!.push(item)
            curW += sep + w
          }
        }

        const isBlockSpecimen = (item: Item): boolean =>
          item.kind === "Tabs" ||
          item.kind === "Tab" ||
          item.kind === "TabPanel" ||
          item.kind === "Collapsible" ||
          item.kind === "Accordion" ||
          item.kind === "AccordionItem" ||
          ((item.kind === "RadioGroup" || item.kind === "Radio" || item.kind === "CheckboxGroup" || item.kind === "CheckboxGroupItem") &&
            (item.controls?.answers?.options?.length ?? 0) > Math.max(36, usableW - prefix.length - 16))

        subRows.forEach((sub, sIdx) => {
          const singleBlock = sub.length === 1 && isBlockSpecimen(sub[0]!)
          const container = singleBlock ? h.box : h.row
          out.push(
            container.key(sIdx === 0 ? group[0].id : `${group[0].id}-wrap-${sIdx}`).children(
              prefix && h.span.face(theme.faces.border).children(prefix),
              sub.map((item, n) =>
                h.span.key(`cell-${item.id}`).children(n ? "   " : "", renderLeaf(item, prefix))
              )
            )
          )
        })
        for (const item of group) {
          if (item.note.trim()) {
            const noteLines = L.wrapText(`${item.label} — ${item.note}`, Math.max(28, usableW - prefix.length - 5))
            noteLines.forEach((line, idx) => {
              out.push(
                h.row.key(`note-${item.id}-${idx}`).keymap(itemKeys(item.id)).children(
                  prefix && h.span.face(theme.faces.border).children(prefix),
                  "  ",
                  h.span.face({ foreground: theme.purple, background: noteBg, weight: "bold" }).children(idx === 0 ? "↳ " : "  "),
                  h.span.face({ foreground: theme.fg, background: noteBg, slant: "italic" }).children(line)
                )
              )
            })
          }
        }
      }
      return out
    }

    const summaryBadges = [
      commentCount ? `${commentCount} note${commentCount === 1 ? "" : "s"}` : "",
      cutCount ? `${cutCount} cut` : ""
    ].filter(Boolean).join(", ")

    return h.col.keymap({
      ...(selected ? itemKeys(model.last) : {}),
      a: Msg.Palette(),
      G: Msg.Feedback(),
      O: Msg.OpenSketch(),
      R: Msg.Reload(),
      W: Msg.CopyBrief(),
      "C-x u": Msg.Undo(),
      "C-/": Msg.Undo(),
      "C-x C-s": Msg.Save()
    }).children(
      header,
      footer,
      h.row(""),

      // Optional agent-drafted header
      (model.sketch.title || model.sketch.revision !== undefined) && h.row.children(
        h.span.face(theme.faces.title).children(sketchTitle),
        model.sketch.revision !== undefined && h.span.children(
          "  ",
          h.span.face({ ...theme.faces.pill, underline: false }).children(` v${model.sketch.revision} `)
        ),
        summaryBadges && h.span.children(
          "  ",
          h.span.face({ ...theme.faces.pillWarning, underline: false }).children(` ${summaryBadges} `)
        )
      ),
      ...(model.sketch.summary
        ? L.wrapText(model.sketch.summary, usableW).map((line, idx) =>
            h.row.key(`summary-${idx}`).face({ foreground: theme.fgMuted, slant: "italic" }).children(line)
          )
        : []),
      (model.sketch.title || model.sketch.revision !== undefined || model.sketch.summary) && h.row(""),

      // External update notice (only when local edits conflict with a new disk revision)
      model.diskNotice && h.row.children(
        h.span.face({ foreground: theme.warning, background: noticeBg, weight: "bold" }).children("▎ ⚠ "),
        h.span.face({ foreground: theme.fg, background: noticeBg }).children(`${model.diskNotice}  `),
        action("Reload latest", Msg.Reload(), "Load the latest revision from disk (undoable)", "warning"),
        " ",
        action("Dismiss", Msg.DismissNotice(), "Keep local edits")
      ),
      model.diskNotice && h.row(""),

      // Top toolbar
      h.row.children(
        action(selected ? "Add component…" : "Add your first component…", Msg.Palette(), "Search components (a)", "accent"),
        selected && h.span.children(" ", action("Overall feedback", Msg.Feedback(), "Comment on the whole mockup (G)")),
        (selected || model.status !== "Ready") && h.span.children(
          " ",
          action("Save", Msg.Save(), `Save to ${path} (C-x C-s)`, model.dirty ? "success" : "neutral")
        ),
        selected && h.span.children(" ", action("Copy brief", Msg.CopyBrief(), "Save & copy critique brief to clipboard (W)")),
        model.history.length > 0 && h.span.children(" ", action("Undo", Msg.Undo(), "Undo the last edit (C-x u)")),
        file.exists() && h.span.children(" ", action("Reload", Msg.Reload(), "Reload sketch from disk (R)")),
        " ",
        action("Open…", Msg.OpenSketch(), "Switch to another sketch in this folder (O)")
      ),
      h.row.face(theme.faces.borderMuted).children("─".repeat(ruleWidth)),
      h.row(""),

      // Live canvas with inline comments & nested groups
      ...renderItems(model.sketch.items, ""),

      // Pinned overall feedback (when present)
      model.sketch.feedback?.trim() && h.row(""),
      model.sketch.feedback?.trim() && h.row.children(
        h.span.face({ foreground: theme.warning, background: feedbackBg, weight: "bold" }).children("▎ Overall feedback: "),
        h.span.face({ foreground: theme.fg, background: feedbackBg, slant: "italic" }).children(model.sketch.feedback.trim()),
        "  ",
        action("Edit", Msg.Feedback(), "Edit overall screen feedback (G)")
      ),

      // Selected item toolbar (split cleanly across 2 rows so buttons never wrap mid-label)
      selected && h.row(""),
      selected && h.row.face(theme.faces.borderMuted).children("─".repeat(ruleWidth)),
      selected && h.row.children(
        h.span.face({ foreground: theme.accent, weight: "bold" }).children("▸ "),
        h.span.face({ foreground: theme.fg, background: theme.cardBg, weight: "semi-bold" }).children(`Selected: ${selected.label}`)
      ),
      selected && h.row.children(
        "  ",
        action("Edit note", Msg.Note({ id: selected.id }), "Add or edit inline critique / behavior note (c)"),
        " ",
        action(
          selected.cut ? "Keep" : "Cut",
          Msg.ToggleCut({ id: selected.id }),
          "Toggle mark-for-removal (x)",
          selected.cut ? "warning" : "neutral"
        ),
        " ",
        action("↑", Msg.Reorder({ id: selected.id, delta: -1 }), "Move up ([)"),
        " ",
        action("↓", Msg.Reorder({ id: selected.id, delta: 1 }), "Move down (])"),
        " ",
        !tabKind(selected.kind) && flow(findEntry(selected.kind)!).length > 0 &&
          h.span.children(action("Edit settings", Msg.Configure({ id: selected.id }), "Change one component setting"), " "),
        tabKind(selected.kind) && h.span.children(
          action("Edit current tab", Msg.TabSettings({ id: selected.id, add: false }), "Change this tab’s title and panel text"),
          " ",
          action("Add tab", Msg.TabSettings({ id: selected.id, add: true }), "Append a tab to this group"),
          " "
        ),
        action("Rename", Msg.Rename({ id: selected.id }), "Change the label (RET)"),
        canPlaceBeside(model.sketch.items, selected.id) && h.span.children(
          " ",
          action(
            selected.placement === "below" ? "Place beside previous" : "Place below previous",
            Msg.Move({ id: selected.id }),
            "Change layout without losing the note (m)"
          )
        ),
        " ",
        action("Delete", Msg.Delete({ id: selected.id }), "Delete item (D · undoable)", "danger")
      ),

      // Quiet status line (mirrors modeLine status in buffer body for accessibility & tests)
      h.row(""),
      h.row.children(
        h.span.face(theme.faces.subtle).children(basename(path)),
        h.span.face(theme.faces.borderMuted).children(" · "),
        h.span.face(
          model.dirty
            ? theme.faces.warning
            : model.status.startsWith("Saved") || model.status.startsWith("Synced")
              ? theme.faces.success
              : theme.faces.muted
        ).children(model.status)
      )
    )
  }
})

function nativeView(
  h: Emacs.H<typeof Msg.Type>,
  item: Item,
  set: (p: Flow.Patch) => typeof Msg.Type,
  theme: Theme.ThemeTokens
) {
  const k = item.kind, label = item.label
  const a = item.controls?.answers ?? {}
  if (isKit(k) || isAscii(k)) throw new Error("Expected a native element")
  switch (k) {
    case "input": return h.input.placeholder(label).value(item.controls?.text ?? "").on("input", ({ value }) => set({ text: value }))
    case "textarea": return h.textarea.value(item.controls?.text ?? "").on("input", ({ value }) => set({ text: value }))
    case "code": return h.code.language(a.language || "text").source(a.source || label)
    case "diff": return h.diff.source(a.source || label)
    case "spacer": case "separator": case "br": return h.span(h[k], h.span.face(theme.faces.muted).children(`⟨${label}⟩`))
    case "icon": return h.span(h.icon, `${a.symbol || "★"} ${label}`)
    case "svg": case "image": return h.span(h[k], h.span.face(theme.faces.muted).children(`▧ ${label} · ${k} slot`))
    // Sandbox chrome: preview the surface in place, never steal an Emacs window.
    case "headerLine": case "tabLine": case "modeLine": case "childFrame": case "sideWindow": case "buffer":
      return h.box(h.span.face({ background: theme.modeLineBg, foreground: theme.modeLineFg }).children(` ${k} │ ${a.surfaceText || a.buffer || a.windowTitle || label} `))
    case "heading": return h.span.face(theme.faces.heading).children(label)
    case "badge": return h.badge.face({ ...theme.faces.pillSuccess, underline: false }).children(`‹${label}›`)
    case "button": return h.button.face({ ...theme.faces.pill, foreground: theme.fg, weight: "semi-bold", underline: false }).children(`[${label}]`)
    case "list": return h.list(h.listItem(`${a.listStyle === "Numbered" ? "1." : a.listStyle === "Checkboxes" ? "[ ]" : "•"} ${label}`))
    case "table": return h.table(h.tableRow((a.headers || label).split(",").map(s => h.tableCell(s.trim()))))
    default: return h[k].children(label)
  }
}

// Drop undefined keys so the strict control schema accepts the patch.
function clean(patch: Flow.Patch): Controls {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Controls
}
type Snapshot = { sketch: Sketch, last: string }
function checkpoint({ sketch, last }: Snapshot) {
  return (history: readonly Snapshot[]) => [...history.slice(-49), { sketch, last }]
}

await Effect.runPromise(Host.run(Composer, {}, {
  mountId: "composer",
  surface: {
    kind: "buffer",
    name: "*Effect UI Composer*",
    readOnly: true,
    display: "switch",
    majorMode: "effect-ui-mode",
    leftMargin: 3,
    rightMargin: 3,
    lineSpacing: 0,
    truncateLines: false,
    hlLine: false,
    lineNumbers: false
  }
}).pipe(Effect.provide(Bridge.stdioLayer({ serverName: "composer" }))))
