import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import {
  AlertDialog,
  DatePicker,
  Field,
  Form,
  Input,
  Meter,
  Progress,
  Select,
  Separator,
  Slider,
  Switch,
  Toaster,
  ToastMessage
} from "@effect/ui-emacs/kit"
import * as Schema from "effect/Schema"
import { StoryEvents, StoryProps } from "../StoryTypes.ts"

const Msg = UiSchema.TaggedEnum({
  SetVersion: { value: Schema.String },
  SetEnv: { value: Schema.String },
  SetCanary: { value: Schema.Number },
  SetDryRun: { checked: Schema.Boolean },
  SetWindow: { value: Schema.String },
  RequestDeploy: {},
  SetConfirmOpen: { open: Schema.Boolean },
  ConfirmDeploy: {},
  CancelDeploy: {}
})

const ENVS = [
  { value: "dev", label: "Development" },
  { value: "staging", label: "Staging" },
  { value: "production", label: "Production (requires confirmation)" }
] as const

const WorkbenchInner = Emacs.component({
  name: "ReleaseWorkbenchInner",
  props: StoryProps,
  model: Schema.Struct({
    version: Schema.String,
    env: Schema.String,
    canaryPct: Schema.Number,
    dryRun: Schema.Boolean,
    deployDate: Schema.String,
    confirmOpen: Schema.Boolean,
    deployProgress: Schema.Number,
    deployCount: Schema.Number
  }),
  message: Msg,
  events: StoryEvents,
  reads: { toaster: Toaster }
}).make({
  init: () => ({
    version: "v0.1.0-rc.1",
    env: "production",
    canaryPct: 25,
    dryRun: false,
    deployDate: "2026-11-30",
    confirmOpen: false,
    deployProgress: 0,
    deployCount: 0
  }),
  update: {
    SetVersion: ($, { value }) =>
      $.evolve({ version: value }).emit(
        StoryEvents.Action({ component: "Workbench.Input", event: "Version", detail: value })
      ),
    SetEnv: ($, { value }) =>
      $.evolve({ env: value }).emit(
        StoryEvents.Action({ component: "Workbench.Select", event: "Env", detail: value })
      ),
    SetCanary: ($, { value }) =>
      $.evolve({ canaryPct: value }).emit(
        StoryEvents.Action({ component: "Workbench.Slider", event: "Canary", detail: `${value}%` })
      ),
    SetDryRun: ($, { checked }) =>
      $.evolve({ dryRun: checked }).emit(
        StoryEvents.Action({ component: "Workbench.Switch", event: "DryRun", detail: String(checked) })
      ),
    SetWindow: ($, { value }) =>
      $.evolve({ deployDate: value }).emit(
        StoryEvents.Action({ component: "Workbench.DatePicker", event: "Window", detail: value })
      ),
    RequestDeploy: ($) => {
      if ($.props.disabled) return $.model
      if ($.model.env === "production" && !$.model.dryRun) {
        return $.evolve({ confirmOpen: true }).emit(
          StoryEvents.Action({
            component: "Workbench.AlertDialog",
            event: "GateOpened",
            detail: `Confirming ${$.model.version} -> production`
          })
        )
      }
      const msg = `${$.model.dryRun ? "[DRY-RUN] " : ""}Deployed ${$.model.version} to ${$.model.env} (${$.model.canaryPct}% canary)`
      return $.evolve({ deployProgress: 100, deployCount: (n) => n + 1 })
        .send(
          Toaster,
          ToastMessage.Show({
            id: `dep-${Date.now()}`,
            text: msg,
            level: "success"
          })
        )
        .emit(StoryEvents.Action({ component: "Workbench", event: "Deployed", detail: msg }))
    },
    SetConfirmOpen: ($, { open }) => $.evolve({ confirmOpen: open }),
    ConfirmDeploy: ($) => {
      const msg = `Deployed ${$.model.version} to PRODUCTION (${$.model.canaryPct}% canary, window ${$.model.deployDate})`
      return $.evolve({
        confirmOpen: false,
        deployProgress: 100,
        deployCount: (n) => n + 1
      })
        .send(
          Toaster,
          ToastMessage.Show({
            id: `dep-${Date.now()}`,
            text: msg,
            level: "success"
          })
        )
        .emit(StoryEvents.Action({ component: "Workbench", event: "ProductionDeployed", detail: msg }))
    },
    CancelDeploy: ($) =>
      $.evolve({ confirmOpen: false }).emit(
        StoryEvents.Action({ component: "Workbench.AlertDialog", event: "Cancelled", detail: "Deploy aborted" })
      )
  },
  view: (h, m) => {
    const p = h.props
    const errors: Record<string, string> = {}
    if (!m.version.startsWith("v")) errors["version"] = "Version should start with 'v' (e.g. v0.1.0)"
    const safetyScore = Math.max(0, 100 - m.canaryPct + (m.dryRun ? 30 : 0))

    return Form(h, {
      props: { errors, disabled: p.disabled },
      onEmit: { Submitted: () => Msg.RequestDeploy() },
      view: (form) =>
        form.root(h.col).children(
          h.heading.face("font-lock-keyword-face").children("Release & Rollout Workbench (Composed Primitives)"),
          h.box.indent(2).children(
            Field(h, {
              props: { name: "version", error: form.errorFor("version"), disabled: p.disabled },
              view: (fld) =>
                fld.root(h.col).children(
                  h.row(
                    "Release Tag:  ",
                    fld.control(
                      Input(h, {
                        value: m.version,
                        disabled: p.disabled,
                        invalid: fld.invalid,
                        onValueChange: (value) => Msg.SetVersion({ value })
                      })
                    )
                  ),
                  fld.error(h.row.children("  ⚠ ", fld.errorText ?? ""))
                )
            }),
            h.row(
              "Environment:  ",
              Select(h, {
                props: {
                  value: m.env,
                  options: [...ENVS],
                  mode: "minibuffer",
                  prompt: "Deploy Target: ",
                  disabled: p.disabled
                },
                onEmit: { Changed: ({ value }) => Msg.SetEnv({ value }) },
                view: (sel) =>
                  sel
                    .trigger(h.button.face(m.env === "production" ? "warning" : "button"))
                    .children(`[${sel.selectedLabel ?? m.env} ▾]`)
              }),
              "   ",
              Switch(h, {
                props: { checked: m.dryRun, disabled: p.disabled },
                onEmit: { Changed: ({ checked }) => Msg.SetDryRun({ checked }) },
                view: (sw) => sw.root(h.button).children(`${sw.glyph} Dry Run`)
              })
            ),
            Slider(h, {
              props: { value: m.canaryPct, min: 5, max: 100, step: 5, width: 20, disabled: p.disabled },
              onEmit: { Changed: ({ value }) => Msg.SetCanary({ value }) },
              view: (sl) =>
                sl.control(h.row).children("Canary Traffic: ", sl.track, " ", h.b(`${sl.value}%`), "  (+/- or f/b)")
            }),
            DatePicker(h, {
              props: { value: m.deployDate, disabled: p.disabled },
              onEmit: { Changed: ({ value }) => Msg.SetWindow({ value }) },
              view: (dp) =>
                h.row(
                  "Release Date: ",
                  dp.trigger(h.button).children(`[📅 ${dp.value ?? "Pick"} ]`),
                  "  ",
                  Meter(h, {
                    value: Math.min(100, safetyScore),
                    low: 30,
                    high: 65,
                    optimum: 90,
                    width: 14,
                    label: "Safety"
                  })
                )
            })
          ),
          Separator(h),

          AlertDialog(h, {
            props: { open: m.confirmOpen },
            onEmit: {
              OpenChanged: ({ open }) => Msg.SetConfirmOpen({ open }),
              Confirmed: () => Msg.ConfirmDeploy(),
              Cancelled: () => Msg.CancelDeploy()
            },
            view: (ad) =>
              h.col(
                h.row(
                  form.submit(h.button.face("success")).children(
                    m.dryRun ? "[Run Dry-Run (C-c C-c)]" : `[Deploy ${m.version} → ${m.env}]`
                  ),
                  "   ",
                  Progress(h, { value: m.deployProgress, width: 16, label: "Status" }),
                  "  ",
                  h.span.face("shadow").children(`Deploys: ${m.deployCount}`)
                ),
                ad.panel(
                  h.box.indent(2).children(
                    h.row.face("warning").children(
                      `⚠ Confirm PRODUCTION deploy of ${m.version} at ${m.canaryPct}% canary?`
                    ),
                    h.row(
                      ad.confirm(h.button.face("error")).children("[Confirm Production Deploy]"),
                      " ",
                      ad.cancel(h.button).children("[Abort (C-g)]")
                    )
                  )
                )
              )
          })
        )
    })
  }
})

const OuterMsg = UiSchema.TaggedEnum({
  Forward: { component: Schema.String, event: Schema.String, detail: Schema.String }
})

export const ComposedAppStory = Emacs.component({
  name: "ComposedAppStory",
  props: StoryProps,
  model: Schema.Null,
  message: OuterMsg,
  events: StoryEvents
}).make({
  init: () => null,
  update: {
    Forward: ($, { component, detail, event }) =>
      $.emit(StoryEvents.Action({ component, event, detail }))
  },
  view: (h) => {
    const p = h.props
    return Toaster(h, {
      props: { echoArea: true, defaultDurationMs: 4000 },
      view: (toaster) =>
        toaster.root(h.col).children(
          toaster.toasts.map((t) =>
            h.row.key(t.id).face("success").children(` ✓ ${t.text} `)
          ),
          WorkbenchInner(h, {
            props: p,
            onEmit: {
              Action: ({ component, detail, event }) =>
                OuterMsg.Forward({ component, event, detail })
            }
          })
        )
    })
  }
})
