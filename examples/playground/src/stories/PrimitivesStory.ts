import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import {
  Avatar,
  Button,
  DirectionProvider,
  Meter,
  Progress,
  Separator
} from "@effect/ui-emacs/kit"
import * as Schema from "effect/Schema"
import { StoryEvents, StoryProps } from "../StoryTypes.ts"

const Msg = UiSchema.TaggedEnum({
  StepProgress: { delta: Schema.Number },
  ToggleIndeterminate: {},
  ToggleDirection: {}
})

const ELISP_SAMPLE = `(defun effect-ui-greet (name)
  "Greet NAME in the echo area."
  (interactive "sName: ")
  (message "Hello from @effect/ui-emacs, %s!" name))`

const DIFF_SAMPLE = `--- a/Counter.ts
+++ b/Counter.ts
@@ -12,2 +12,3 @@
   init: () => ({ count: 0 }),
-  view: (h, m) => h.row("Count: ", String(m.count))
+  view: (h, m) =>
+    h.row(h.badge("LIVE"), " Count: ", h.b(String(m.count)))`

export const PrimitivesStory = Emacs.component({
  name: "PrimitivesStory",
  props: StoryProps,
  model: Schema.Struct({
    progress: Schema.Number,
    indeterminate: Schema.Boolean,
    direction: Schema.Literals(["ltr", "rtl"])
  }),
  message: Msg,
  events: StoryEvents
}).make({
  init: () => ({
    progress: 68,
    indeterminate: false,
    direction: "ltr" as const
  }),
  update: {
    StepProgress: ($, { delta }) => {
      const next = Math.max(0, Math.min(100, $.model.progress + delta))
      return $.evolve({ progress: next, indeterminate: false }).emit(
        StoryEvents.Action({
          component: "Progress/Meter",
          event: "Updated",
          detail: `value=${next}%`
        })
      )
    },
    ToggleIndeterminate: ($) => {
      const next = !$.model.indeterminate
      return $.evolve({ indeterminate: next }).emit(
        StoryEvents.Action({
          component: "Progress",
          event: "ModeChanged",
          detail: next ? "indeterminate" : "determinate"
        })
      )
    },
    ToggleDirection: ($) => {
      const next = $.model.direction === "ltr" ? ("rtl" as const) : ("ltr" as const)
      return $.evolve({ direction: next }).emit(
        StoryEvents.Action({
          component: "DirectionProvider",
          event: "DirectionChanged",
          detail: `direction=${next}`
        })
      )
    }
  },
  view: (h, m) => {
    const p = h.props
    return DirectionProvider(h, {
      props: { direction: m.direction },
      view: (dir) =>
        dir.root(h.col).children(
          h.heading.face("font-lock-keyword-face").children("1. Typography, Badges, Avatars & Right-Aligned Spacer"),
          h.row(
            Avatar(h, { name: "Grace Hopper" }),
            " ",
            Avatar(h, { name: "Richard Stallman", face: "font-lock-type-face" }),
            "  ",
            h.badge.face("success").children("ACTIVE"),
            " ",
            h.badge.face("warning").children("BETA"),
            " ",
            h.b("Bold"),
            " ",
            h.i("Italic"),
            " ",
            h.u("Underline"),
            h.spacer.align("right"),
            h.span.face("shadow").children(`dir=${dir.direction.toUpperCase()}`)
          ),
          h.row(
            Button(h, {
              disabled: p.disabled,
              onPress: Msg.ToggleDirection()
            }).children(`[Direction: ${m.direction.toUpperCase()}]`),
            "  ",
            h.span.face("shadow").children("Press RET on any button, or TAB to jump between controls.")
          ),
          Separator(h),

          h.heading.face("font-lock-keyword-face").children("2. Progress & Meter Gauges (Live Face Thresholds)"),
          h.row(
            Progress(h, {
              value: m.indeterminate ? null : m.progress,
              width: 24,
              label: "Build"
            })
          ),
          h.row(
            Meter(h, {
              value: m.progress,
              low: 30,
              high: 70,
              optimum: 90,
              width: 24,
              label: "Health"
            }),
            "  ",
            h.span.face("shadow").children(
              m.progress >= 70
                ? "(optimum -> success)"
                : m.progress >= 30
                ? "(suboptimum -> warning)"
                : "(critical -> error)"
            )
          ),
          h.row(
            Button(h, {
              disabled: p.disabled,
              onPress: Msg.StepProgress({ delta: -15 })
            }).children("[-15%]"),
            " ",
            Button(h, {
              disabled: p.disabled,
              onPress: Msg.StepProgress({ delta: 15 })
            }).children("[+15%]"),
            " ",
            Button(h, {
              disabled: p.disabled,
              onPress: Msg.ToggleIndeterminate()
            }).children(m.indeterminate ? "[Determinate]" : "[Indeterminate]")
          ),
          Separator(h),

          !p.compact
            ? h.col(
              h.heading.face("font-lock-keyword-face").children("3. Native Emacs Font-Lock Code & Unified Diff"),
              h.box.indent(2).children(
                h.code.language("elisp").source(ELISP_SAMPLE),
                h.br,
                h.diff.source(DIFF_SAMPLE)
              )
            )
            : h.row(h.span.face("shadow").children("(Compact mode: code & diff blocks folded)"))
        )
    })
  }
})
