import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsCommand from "@effect/ui-emacs/EmacsCommand"
import { Button, Separator } from "@effect/ui-emacs/kit"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { StoryEvents, StoryProps } from "../StoryTypes.ts"

const Msg = UiSchema.TaggedEnum({
  AskString: {},
  GotString: { value: Schema.Option(Schema.String) },
  AskChoice: {},
  GotChoice: { value: Schema.Option(Schema.String) },
  AskMulti: {},
  GotMulti: { value: Schema.Option(Schema.Array(Schema.String)) },
  AskConfirm: {},
  GotConfirm: { value: Schema.Option(Schema.Boolean) },
  AskFile: {},
  GotFile: { value: Schema.Option(Schema.String) },
  OpenEditOrg: {},
  SavedOrg: { value: Schema.Option(Schema.String) },
  OpenEditElisp: {},
  SavedElisp: { value: Schema.Option(Schema.String) }
})

export const EmacsNativeStory = Emacs.component({
  name: "EmacsNativeStory",
  props: StoryProps,
  model: Schema.Struct({
    lastString: Schema.String,
    lastChoice: Schema.String,
    lastTags: Schema.Array(Schema.String),
    lastConfirm: Schema.String,
    lastFile: Schema.String,
    orgDoc: Schema.String,
    elispDoc: Schema.String
  }),
  message: Msg,
  events: StoryEvents
}).make({
  init: () => ({
    lastString: "(press button to prompt)",
    lastChoice: "Effect UI",
    lastTags: ["emacs", "effect"],
    lastConfirm: "(none yet)",
    lastFile: "(none yet)",
    orgDoc: "* Release Notes\n- Tree-aware 3-marker buffer DOM\n- Native minibuffer & editBuffer RPCs\n- Edit me with C-c C-c to commit!",
    elispDoc: "(defun my-playground-hook ()\n  \"Saved directly from Emacs editBuffer.\"\n  (message \"Live from Emacs!\"))"
  }),
  update: {
    AskString: ($) =>
      $.run(
        EmacsCommand.readString(
          { prompt: "Your name: ", initialInput: $.model.lastString === "(press button to prompt)" ? "" : $.model.lastString },
          (value) => Msg.GotString({ value })
        )
      ),
    GotString: ($, { value }) =>
      Option.isSome(value)
        ? $.evolve({ lastString: value.value }).emit(
          StoryEvents.Action({ component: "EmacsCommand.readString", event: "Resolved", detail: value.value })
        )
        : $.emit(
          StoryEvents.Action({ component: "EmacsCommand.readString", event: "Cancelled", detail: "C-g -> Option.none()" })
        ),

    AskChoice: ($) =>
      $.run(
        EmacsCommand.completingRead(
          {
            prompt: "Favorite framework: ",
            candidates: ["Effect UI", "Org Mode", "Magit", "Transient", "Vertico + Orderless"]
          },
          (value) => Msg.GotChoice({ value })
        )
      ),
    GotChoice: ($, { value }) =>
      Option.isSome(value)
        ? $.evolve({ lastChoice: value.value }).emit(
          StoryEvents.Action({ component: "EmacsCommand.completingRead", event: "Resolved", detail: value.value })
        )
        : $.emit(
          StoryEvents.Action({ component: "EmacsCommand.completingRead", event: "Cancelled", detail: "C-g" })
        ),

    AskMulti: ($) =>
      $.run(
        EmacsCommand.completingReadMultiple(
          {
            prompt: "Tags (comma-separated): ",
            candidates: ["emacs", "effect", "typescript", "elisp", "daemon", "kit"]
          },
          (value) => Msg.GotMulti({ value })
        )
      ),
    GotMulti: ($, { value }) =>
      Option.isSome(value)
        ? $.evolve({ lastTags: value.value }).emit(
          StoryEvents.Action({
            component: "EmacsCommand.completingReadMultiple",
            event: "Resolved",
            detail: value.value.join(", ")
          })
        )
        : $.emit(
          StoryEvents.Action({ component: "EmacsCommand.completingReadMultiple", event: "Cancelled", detail: "C-g" })
        ),

    AskConfirm: ($) =>
      $.run(
        EmacsCommand.yOrNP({ prompt: "Ship @effect/ui-emacs today? " }, (value) =>
          Msg.GotConfirm({ value })
        )
      ),
    GotConfirm: ($, { value }) => {
      const label = Option.isSome(value) ? (value.value ? "YES" : "NO") : "CANCELLED"
      return $.evolve({ lastConfirm: label }).emit(
        StoryEvents.Action({ component: "EmacsCommand.yOrNP", event: "Resolved", detail: label })
      )
    },

    AskFile: ($) =>
      $.run(
        EmacsCommand.readFileName({ prompt: "Pick any file: " }, (value) =>
          Msg.GotFile({ value })
        )
      ),
    GotFile: ($, { value }) =>
      Option.isSome(value)
        ? $.evolve({ lastFile: value.value }).emit(
          StoryEvents.Action({ component: "EmacsCommand.readFileName", event: "Resolved", detail: value.value })
        )
        : $.emit(
          StoryEvents.Action({ component: "EmacsCommand.readFileName", event: "Cancelled", detail: "C-g" })
        ),

    OpenEditOrg: ($) =>
      $.run(
        EmacsCommand.editBuffer(
          {
            content: $.model.orgDoc,
            mode: "org-mode",
            title: "*Playground Edit (org-mode)*"
          },
          (value) => Msg.SavedOrg({ value })
        )
      ),
    SavedOrg: ($, { value }) =>
      Option.isSome(value)
        ? $.evolve({ orgDoc: value.value }).emit(
          StoryEvents.Action({
            component: "EmacsCommand.editBuffer(org-mode)",
            event: "Committed",
            detail: `${value.value.length} chars`
          })
        )
        : $.emit(
          StoryEvents.Action({
            component: "EmacsCommand.editBuffer(org-mode)",
            event: "Cancelled",
            detail: "C-c C-k"
          })
        ),

    OpenEditElisp: ($) =>
      $.run(
        EmacsCommand.editBuffer(
          {
            content: $.model.elispDoc,
            mode: "emacs-lisp-mode",
            title: "*Playground Edit (emacs-lisp-mode)*"
          },
          (value) => Msg.SavedElisp({ value })
        )
      ),
    SavedElisp: ($, { value }) =>
      Option.isSome(value)
        ? $.evolve({ elispDoc: value.value }).emit(
          StoryEvents.Action({
            component: "EmacsCommand.editBuffer(elisp)",
            event: "Committed",
            detail: `${value.value.length} chars`
          })
        )
        : $.emit(
          StoryEvents.Action({
            component: "EmacsCommand.editBuffer(elisp)",
            event: "Cancelled",
            detail: "C-c C-k"
          })
        )
  },
  view: (h, m) => {
    const p = h.props
    return h.col(
      h.heading.face("font-lock-keyword-face").children("1. Native Minibuffer & Completion Commands (Paradigm #2)"),
      h.row(
        Button(h, { disabled: p.disabled, onPress: Msg.AskString() }).children("[readString]"),
        "  → ",
        h.span.face("font-lock-string-face").children(m.lastString)
      ),
      h.row(
        Button(h, { disabled: p.disabled, onPress: Msg.AskChoice() }).children("[completingRead]"),
        "  → ",
        h.span.face("font-lock-string-face").children(m.lastChoice)
      ),
      h.row(
        Button(h, { disabled: p.disabled, onPress: Msg.AskMulti() }).children("[completingReadMultiple]"),
        "  → ",
        h.span.face("font-lock-string-face").children(m.lastTags.join(", ") || "(none)")
      ),
      h.row(
        Button(h, { disabled: p.disabled, onPress: Msg.AskConfirm() }).children("[yOrNP]"),
        "  → ",
        h.span.face("font-lock-constant-face").children(m.lastConfirm)
      ),
      h.row(
        Button(h, { disabled: p.disabled, onPress: Msg.AskFile() }).children("[readFileName]"),
        "  → ",
        h.span.face("font-lock-string-face").children(m.lastFile)
      ),
      Separator(h),

      h.heading.face("font-lock-keyword-face").children("2. Dedicated Major-Mode Edit Buffer (Paradigm #3 — like org-edit-src-code)"),
      h.row(
        Button(h, { disabled: p.disabled, onPress: Msg.OpenEditOrg() }).children("[Edit Org Notes (org-mode)]"),
        " ",
        Button(h, { disabled: p.disabled, onPress: Msg.OpenEditElisp() }).children("[Edit Elisp Snippet (emacs-lisp-mode)]")
      ),
      h.box.indent(2).children(
        h.row.face("shadow").children("Org buffer content:"),
        h.code.language("org").source(m.orgDoc),
        h.br,
        h.row.face("shadow").children("Elisp buffer content:"),
        h.code.language("elisp").source(m.elispDoc)
      )
    )
  }
})
