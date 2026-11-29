import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsCommand from "@effect/ui-emacs/EmacsCommand"
import * as EmacsSubscription from "@effect/ui-emacs/EmacsSubscription"
import {
  Accordion,
  AccordionItem,
  Button,
  Checkbox,
  Toaster,
  ToastMessage
} from "@effect/ui-emacs/kit"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"

const Bucket = Schema.Literals(["Today", "Next", "Someday"])
type Bucket = typeof Bucket.Type

const Task = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  bucket: Bucket,
  done: Schema.Boolean,
  notes: Schema.String
})
type Task = typeof Task.Type

const TasksMessage = UiSchema.TaggedEnum({
  UpdatedFilter: { query: Schema.String },
  UpdatedOpenBuckets: { buckets: Schema.Array(Schema.String) },
  ToggledTask: { id: Schema.String },
  RequestedNewTask: {},
  CreatedTask: { title: Schema.Option(Schema.String) },
  RequestedMoveTask: { id: Schema.String },
  MovedTask: { id: Schema.String, bucket: Schema.Option(Schema.String) },
  RequestedEditNotes: { id: Schema.String },
  SavedNotes: { id: Schema.String, notes: Schema.Option(Schema.String) },
  RequestedDeleteTask: { id: Schema.String },
  ConfirmedDeleteTask: { id: Schema.String, accepted: Schema.Option(Schema.Boolean) }
})

const initialTasks: ReadonlyArray<Task> = [
  {
    id: "t1",
    title: "Build marker-span DOM engine",
    bucket: "Today",
    done: true,
    notes: "Three non-advancing markers per node with strict nesting invariants."
  },
  {
    id: "t2",
    title: "Try inline filter, completing-read, and editBuffer together",
    bucket: "Today",
    done: false,
    notes: "Press m to move bucket, e to edit notes in a major-mode buffer, d to delete."
  },
  {
    id: "t3",
    title: "Add Unix socket shared daemon mode",
    bucket: "Next",
    done: false,
    notes: "Phase 5: share Query cache & DevTools across buffers."
  },
  {
    id: "t4",
    title: "Publish @effect/ui-emacs to MELPA & npm",
    bucket: "Someday",
    done: false,
    notes: ""
  }
]

const buckets: ReadonlyArray<Bucket> = ["Today", "Next", "Someday"]

const TasksBoard = Emacs.component({
  name: "TasksBoard",
  model: Schema.Struct({
    tasks: Schema.Array(Task),
    filter: Schema.String,
    openBuckets: Schema.Array(Schema.String),
    nextId: Schema.Number
  }),
  message: TasksMessage
}).make({
  init: () => ({
    tasks: [...initialTasks],
    filter: "",
    openBuckets: ["Today", "Next"],
    nextId: 5
  }),
  update: {
    UpdatedFilter: ($, { query }) => $.evolve({ filter: query }),
    UpdatedOpenBuckets: ($, { buckets }) => $.evolve({ openBuckets: buckets }),
    ToggledTask: ($, { id }) =>
      $.evolve({
        tasks: (tasks) =>
          tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
      }),
    RequestedNewTask: ($) =>
      $.run(
        EmacsCommand.readString({ prompt: "New task: " }, (title) =>
          TasksMessage.CreatedTask({ title })
        )
      ),
    CreatedTask: ($, { title }) => {
      if (Option.isNone(title) || title.value.trim().length === 0) return $.model
      const task: Task = {
        id: `t${$.model.nextId}`,
        title: title.value.trim(),
        bucket: "Today",
        done: false,
        notes: ""
      }
      return $.evolve({
        tasks: (tasks) => [task, ...tasks],
        nextId: (n) => n + 1
      }).send(
        Toaster,
        ToastMessage.Show({ id: task.id, text: `Added: ${task.title}` })
      )
    },
    RequestedMoveTask: ($, { id }) =>
      $.run(
        EmacsCommand.completingRead(
          { prompt: "Move to bucket: ", candidates: buckets, requireMatch: true },
          (bucket) => TasksMessage.MovedTask({ id, bucket })
        )
      ),
    MovedTask: ($, { bucket, id }) => {
      if (Option.isNone(bucket)) return $.model
      const nextBucket = bucket.value as Bucket
      return $.evolve({
        tasks: (tasks) =>
          tasks.map((t) => (t.id === id ? { ...t, bucket: nextBucket } : t))
      }).send(
        Toaster,
        ToastMessage.Show({ id: `mv-${id}`, text: `Moved task to ${nextBucket}` })
      )
    },
    RequestedEditNotes: ($, { id }) => {
      const task = $.model.tasks.find((t) => t.id === id)
      if (task === undefined) return $.model
      return $.run(
        EmacsCommand.editBuffer(
          { content: task.notes, mode: "markdown-mode", title: task.title },
          (notes) => TasksMessage.SavedNotes({ id, notes })
        )
      )
    },
    SavedNotes: ($, { id, notes }) => {
      if (Option.isNone(notes)) return $.model
      return $.evolve({
        tasks: (tasks) =>
          tasks.map((t) => (t.id === id ? { ...t, notes: notes.value } : t))
      }).send(
        Toaster,
        ToastMessage.Show({ id: `note-${id}`, text: "Saved notes" })
      )
    },
    RequestedDeleteTask: ($, { id }) => {
      const task = $.model.tasks.find((t) => t.id === id)
      if (task === undefined) return $.model
      return $.run(
        EmacsCommand.yOrNP({ prompt: `Delete "${task.title}"? ` }, (accepted) =>
          TasksMessage.ConfirmedDeleteTask({ id, accepted })
        )
      )
    },
    ConfirmedDeleteTask: ($, { accepted, id }) => {
      if (Option.isNone(accepted) || !accepted.value) return $.model
      return $.evolve({
        tasks: (tasks) => tasks.filter((t) => t.id !== id)
      }).send(
        Toaster,
        ToastMessage.Show({ id: `del-${id}`, text: "Deleted task" })
      )
    }
  },
  subscriptions: () => [
    EmacsSubscription.shortcuts([
      { key: "c", message: TasksMessage.RequestedNewTask() }
    ])
  ],
  view: (h, model) => {
    const query = model.filter.trim().toLowerCase()
    const visible = query.length === 0
      ? model.tasks
      : model.tasks.filter(
        (t) =>
          t.title.toLowerCase().includes(query) ||
          t.notes.toLowerCase().includes(query)
      )
    const remaining = model.tasks.filter((t) => !t.done).length

    return h.col.children(
      h.headerLine(
        h.b(" Effect UI Tasks "),
        h.spacer.align("right"),
        `${remaining} remaining · ${model.tasks.length} total `
      ),
      h.row(
        "Filter: ",
        h.input
          .value(model.filter)
          .placeholder("type to filter...")
          .on("input", ({ value }) => TasksMessage.UpdatedFilter({ query: value })),
        "  ",
        Button(h, { onPress: TasksMessage.RequestedNewTask() }).children("[+ New (c)]")
      ),
      h.separator,
      Accordion(h, {
        props: { value: model.openBuckets, multiple: true },
        onEmit: {
          Toggled: ({ value }) => TasksMessage.UpdatedOpenBuckets({ buckets: value })
        },
        view: (acc) =>
          acc.root(h.col).children(
            buckets.map((bucket) => {
              const items = visible.filter((t) => t.bucket === bucket)
              return AccordionItem(h, {
                key: bucket,
                props: { value: bucket },
                view: (item) =>
                  item.root(h.section).children(
                    h.row(
                      item.trigger(h.button.face("bold")).children(
                        `${item.indicator} ${bucket} (${items.length})`
                      )
                    ),
                    item.panel(h.box.indent(2))?.children(
                      items.length === 0
                        ? h.row.face("shadow").children("(no tasks)")
                        : items.map((task) =>
                          h.row
                            .key(task.id)
                            .keymap({
                              m: TasksMessage.RequestedMoveTask({ id: task.id }),
                              e: TasksMessage.RequestedEditNotes({ id: task.id }),
                              d: TasksMessage.RequestedDeleteTask({ id: task.id })
                            })
                            .children(
                              Checkbox(h, {
                                checked: task.done,
                                onToggle: TasksMessage.ToggledTask({ id: task.id })
                              }),
                              " ",
                              h.span
                                .face(task.done ? { inherit: "shadow", strikeThrough: true } : "default")
                                .children(task.title),
                              task.notes.length > 0 &&
                                h.span.face("shadow").children("  [note]"),
                              h.spacer.align("right"),
                              h.badge.face("shadow").children("[m]ove [e]dit [d]el")
                            )
                        )
                    )
                  )
              })
            })
          )
      }),
      h.br,
      h.row.face("shadow").children(
        "Keys: TAB fold section · SPC/RET toggle · c new · m move · e edit note · d delete"
      )
    )
  }
})

export const TasksApp = Emacs.component({
  name: "TasksApp",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Toaster(h, {
      props: { echoArea: true },
      view: (toaster) =>
        toaster.root(h.col).children(
          TasksBoard(h, {}),
          toaster.toasts.map((t) =>
            h.row.key(t.id).face("highlight").children(`• ${t.text}`)
          )
        )
    })
})
