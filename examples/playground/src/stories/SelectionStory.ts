import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import {
  Autocomplete,
  Combobox,
  Select,
  Separator
} from "@effect/ui-emacs/kit"
import * as Schema from "effect/Schema"
import { StoryEvents, StoryProps } from "../StoryTypes.ts"

const Msg = UiSchema.TaggedEnum({
  PickedMinibuffer: { value: Schema.String },
  PickedInline: { value: Schema.String },
  PickedCombo: { value: Schema.String },
  SetAuto: { value: Schema.String },
  SubmittedAuto: { value: Schema.String }
})

const ENV_OPTIONS = [
  { value: "dev", label: "Development (local)" },
  { value: "staging", label: "Staging (us-east-1)" },
  { value: "prod", label: "Production (global)" }
] as const

const PARADIGM_OPTIONS = [
  { value: "inline", label: "Inline Editable Buffer Fields" },
  { value: "minibuffer", label: "Native Minibuffer / Vertico" },
  { value: "edit-buffer", label: "Dedicated Major-Mode Edit Buffer" }
] as const

const PACKAGES = [
  { value: "effect", label: "effect (core)" },
  { value: "ui", label: "@effect/ui" },
  { value: "ui-emacs", label: "@effect/ui-emacs" },
  { value: "ui-kit", label: "@effect/ui-emacs/kit" },
  { value: "sql", label: "@effect/sql" },
  { value: "rpc", label: "@effect/rpc" }
] as const

const COMMANDS = [
  "effect-ui-playground",
  "effect-ui-playground-restart",
  "effect-ui-playground-edit-story",
  "effect-ui-start-process",
  "effect-ui-connect-daemon",
  "org-agenda",
  "magit-status"
] as const

export const SelectionStory = Emacs.component({
  name: "SelectionStory",
  props: StoryProps,
  model: Schema.Struct({
    env: Schema.String,
    paradigm: Schema.String,
    pkg: Schema.NullOr(Schema.String),
    autoQuery: Schema.String,
    lastAutoSubmit: Schema.NullOr(Schema.String)
  }),
  message: Msg,
  events: StoryEvents
}).make({
  init: () => ({
    env: "staging",
    paradigm: "minibuffer",
    pkg: "ui-emacs",
    autoQuery: "effect-ui",
    lastAutoSubmit: null
  }),
  update: {
    PickedMinibuffer: ($, { value }) =>
      $.evolve({ env: value }).emit(
        StoryEvents.Action({ component: "Select(minibuffer)", event: "Changed", detail: value })
      ),
    PickedInline: ($, { value }) =>
      $.evolve({ paradigm: value }).emit(
        StoryEvents.Action({ component: "Select(inline)", event: "Changed", detail: value })
      ),
    PickedCombo: ($, { value }) =>
      $.evolve({ pkg: value }).emit(
        StoryEvents.Action({ component: "Combobox", event: "Selected", detail: value })
      ),
    SetAuto: ($, { value }) =>
      $.evolve({ autoQuery: value }).emit(
        StoryEvents.Action({ component: "Autocomplete", event: "ValueChanged", detail: value })
      ),
    SubmittedAuto: ($, { value }) =>
      $.evolve({ lastAutoSubmit: value, autoQuery: value }).emit(
        StoryEvents.Action({ component: "Autocomplete", event: "Submitted", detail: value })
      )
  },
  view: (h, m) => {
    const p = h.props
    return h.col(
      h.heading.face("font-lock-keyword-face").children("1. Select — Minibuffer Mode (Native completing-read) vs Inline Mode"),
      h.row(
        "Minibuffer Select: ",
        Select(h, {
          key: "minibuffer-select",
          props: {
            value: m.env,
            options: [...ENV_OPTIONS],
            mode: "minibuffer",
            prompt: "Choose Environment: ",
            disabled: p.disabled
          },
          onEmit: { Changed: ({ value }) => Msg.PickedMinibuffer({ value }) },
          view: (sel) =>
            sel
              .trigger(h.button.face("font-lock-function-name-face"))
              .children(`[${sel.selectedLabel ?? "Select..."} ▾]`)
        }),
        "  ",
        h.span.face("shadow").children("(opens Emacs minibuffer / Vertico!)")
      ),
      Select(h, {
        key: "inline-select",
        props: {
          value: m.paradigm,
          options: [...PARADIGM_OPTIONS],
          mode: "inline",
          disabled: p.disabled
        },
        onEmit: { Changed: ({ value }) => Msg.PickedInline({ value }) },
        view: (sel) =>
          h.col(
            h.row(
              "Inline Select:     ",
              sel
                .trigger(h.button)
                .children(`[${sel.selectedLabel ?? "Select..."} ${sel.open ? "▴" : "▾"}]`),
              "  ",
              h.span.face("shadow").children("(n/p/RET inside inline dropdown, C-g closes)")
            ),
            sel.list(
              h.box.indent(4).children(
                sel.options.map((opt) => {
                  const o = sel.option(opt)
                  return o
                    .item(
                      h.row.key(opt.value).face(o.highlighted ? "highlight" : undefined)
                    )
                    .children(o.selected ? "● " : "  ", o.label)
                })
              )
            )
          )
      }),
      Separator(h),

      h.heading.face("font-lock-keyword-face").children("2. Combobox (Live Inline Filter + Keyboard List)"),
      Combobox(h, {
        props: {
          value: m.pkg,
          options: [...PACKAGES],
          placeholder: "Filter packages..."
        },
        onEmit: { Changed: ({ value }) => Msg.PickedCombo({ value }) },
        view: (cb) =>
          cb.root(h.col).children(
            h.row(
              "Package: ",
              cb.input(h.input.face("widget-field")),
              "  Selected: ",
              h.b(m.pkg ?? "(none)")
            ),
            h.box.indent(2).children(
              cb.filtered.length === 0
                ? h.row(h.span.face("shadow").children("(no matches)"))
                : cb.filtered.map((opt) => {
                  const o = cb.option(opt)
                  return o
                    .item(
                      h.row.key(opt.value).face(o.highlighted ? "highlight" : undefined)
                    )
                    .children(o.highlighted ? "▸ " : "  ", o.label)
                })
            )
          )
      }),
      Separator(h),

      h.heading.face("font-lock-keyword-face").children("3. Autocomplete (Free-form + Suggestion Completion)"),
      Autocomplete(h, {
        props: {
          value: m.autoQuery,
          suggestions: [...COMMANDS]
        },
        onEmit: {
          ValueChanged: ({ value }) => Msg.SetAuto({ value }),
          Submitted: ({ value }) => Msg.SubmittedAuto({ value })
        },
        view: (ac) =>
          ac.root(h.col).children(
            h.row(
              "M-x Command: ",
              ac.input(h.input.placeholder("Type command...").face("widget-field")),
              "  ",
              h.span.face("shadow").children(
                m.lastAutoSubmit ? `Last submitted: ${m.lastAutoSubmit}` : "(type or RET)"
              )
            ),
            h.box.indent(2).children(
              ac.filtered.slice(0, 4).map((cmd, idx) => {
                const s = ac.suggestion(cmd, idx)
                return s
                  .item(
                    h.row.key(cmd).face(s.highlighted ? "highlight" : "font-lock-constant-face")
                  )
                  .children("  ", cmd)
              })
            )
          )
      })
    )
  }
})
