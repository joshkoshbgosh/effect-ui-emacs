import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import {
  AlertDialog,
  Button,
  Dialog,
  Drawer,
  Popover,
  PreviewCard,
  Separator,
  Toaster,
  ToastMessage,
  Tooltip
} from "@effect/ui-emacs/kit"
import * as Schema from "effect/Schema"
import { StoryEvents, StoryProps } from "../StoryTypes.ts"

const ToastButtonsMsg = UiSchema.TaggedEnum({
  Fire: {
    level: Schema.Literals(["info", "success", "warning", "error"]),
    text: Schema.String
  }
})

const ToastButtons = Emacs.component({
  name: "PlaygroundToastButtons",
  props: Schema.Struct({ disabled: Schema.Boolean }),
  model: Schema.Null,
  message: ToastButtonsMsg,
  events: StoryEvents,
  reads: { toaster: Toaster }
}).make({
  init: () => null,
  update: {
    Fire: ($, { level, text }) =>
      $.send(
        Toaster,
        ToastMessage.Show({
          id: `toast-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          text,
          level
        })
      ).emit(
        StoryEvents.Action({
          component: "Toaster",
          event: "ToastAdded",
          detail: `[${level}] ${text}`
        })
      )
  },
  view: (h) => {
    const p = h.props
    return h.row(
      "Fire Toast (echo area + banner): ",
      Button(h, {
        disabled: p.disabled,
        onPress: ToastButtonsMsg.Fire({ level: "info", text: "Synced 42 buffer nodes in 1.2ms" })
      }).children("[Info]"),
      " ",
      Button(h, {
        disabled: p.disabled,
        face: "success",
        onPress: ToastButtonsMsg.Fire({ level: "success", text: "Build succeeded with 0 errors" })
      }).children("[Success]"),
      " ",
      Button(h, {
        disabled: p.disabled,
        face: "warning",
        onPress: ToastButtonsMsg.Fire({ level: "warning", text: "Emacs 29.1 fallback active for child frames" })
      }).children("[Warning]"),
      " ",
      Button(h, {
        disabled: p.disabled,
        face: "error",
        onPress: ToastButtonsMsg.Fire({ level: "error", text: "Simulated RPC error (recoverable)" })
      }).children("[Error]")
    )
  }
})

const Msg = UiSchema.TaggedEnum({
  SetDialog: { open: Schema.Boolean },
  SetAlert: { open: Schema.Boolean },
  ConfirmedAlert: {},
  CancelledAlert: {},
  SetPopover: { open: Schema.Boolean },
  SetDrawer: { open: Schema.Boolean },
  ForwardAction: {
    component: Schema.String,
    event: Schema.String,
    detail: Schema.String
  }
})

export const OverlaysStory = Emacs.component({
  name: "OverlaysStory",
  props: StoryProps,
  model: Schema.Struct({
    dialogOpen: Schema.Boolean,
    alertOpen: Schema.Boolean,
    popoverOpen: Schema.Boolean,
    drawerOpen: Schema.Boolean,
    confirmCount: Schema.Number
  }),
  message: Msg,
  events: StoryEvents
}).make({
  init: () => ({
    dialogOpen: false,
    alertOpen: false,
    popoverOpen: false,
    drawerOpen: false,
    confirmCount: 0
  }),
  update: {
    SetDialog: ($, { open }) =>
      $.evolve({ dialogOpen: open }).emit(
        StoryEvents.Action({ component: "Dialog", event: "OpenChanged", detail: `open=${open}` })
      ),
    SetAlert: ($, { open }) =>
      $.evolve({ alertOpen: open }).emit(
        StoryEvents.Action({ component: "AlertDialog", event: "OpenChanged", detail: `open=${open}` })
      ),
    ConfirmedAlert: ($) =>
      $.evolve({ alertOpen: false, confirmCount: (n) => n + 1 }).emit(
        StoryEvents.Action({
          component: "AlertDialog",
          event: "Confirmed",
          detail: `confirmations=${$.model.confirmCount + 1}`
        })
      ),
    CancelledAlert: ($) =>
      $.evolve({ alertOpen: false }).emit(
        StoryEvents.Action({ component: "AlertDialog", event: "Cancelled", detail: "cancelled" })
      ),
    SetPopover: ($, { open }) =>
      $.evolve({ popoverOpen: open }).emit(
        StoryEvents.Action({ component: "Popover", event: "OpenChanged", detail: `open=${open}` })
      ),
    SetDrawer: ($, { open }) =>
      $.evolve({ drawerOpen: open }).emit(
        StoryEvents.Action({ component: "Drawer", event: "OpenChanged", detail: `open=${open}` })
      ),
    ForwardAction: ($, { component, detail, event }) =>
      $.emit(StoryEvents.Action({ component, event, detail }))
  },
  view: (h, m) => {
    const p = h.props
    return Toaster(h, {
      props: { echoArea: true, defaultDurationMs: 4000 },
      view: (toaster) =>
        toaster.root(h.col).children(
          toaster.toasts.length > 0
            ? h.box.indent(1).children(
              toaster.toasts.map((toast) =>
                h.row
                  .key(toast.id)
                  .face(
                    toast.level === "error"
                      ? "error"
                      : toast.level === "warning"
                      ? "warning"
                      : toast.level === "success"
                      ? "success"
                      : "highlight"
                  )
                  .children(` [${toast.level.toUpperCase()}] ${toast.text} `)
              )
            )
            : undefined,

          h.heading.face("font-lock-keyword-face").children("1. Dialog, AlertDialog, Popover & Drawer"),
          h.row(
            Dialog(h, {
              props: { open: m.dialogOpen },
              onEmit: { OpenChanged: ({ open }) => Msg.SetDialog({ open }) },
              view: (d) =>
                h.col(
                  d.trigger(h.button.disabled(p.disabled)).children("[Open Dialog]"),
                  d.panel(
                    h.box.indent(2).children(
                      h.row.face("bold").children("┌─ Dialog Panel (C-g or q to dismiss) ─┐"),
                      h.row("Dialogs render inline or in child-frames while capturing C-g cleanly."),
                      h.row(d.close(h.button).children("[Close Dialog]"))
                    )
                  )
                )
            })
          ),
          AlertDialog(h, {
            props: { open: m.alertOpen },
            onEmit: {
              OpenChanged: ({ open }) => Msg.SetAlert({ open }),
              Confirmed: () => Msg.ConfirmedAlert(),
              Cancelled: () => Msg.CancelledAlert()
            },
            view: (ad) =>
              h.col(
                h.row(
                  ad.trigger(h.button.disabled(p.disabled).face("warning")).children("[Open AlertDialog]"),
                  "  ",
                  h.span.face("shadow").children(`Confirmed ${m.confirmCount} time(s)`)
                ),
                ad.panel(
                  h.box.indent(2).children(
                    h.row.face("error").children("⚠ Purge local build cache? This cannot be undone."),
                    h.row(
                      ad.confirm(h.button.face("error")).children("[Yes, Purge]"),
                      " ",
                      ad.cancel(h.button).children("[Cancel (C-g)]")
                    )
                  )
                )
              )
          }),
          Popover(h, {
            props: { open: m.popoverOpen, side: "bottom", align: "start" },
            onEmit: { OpenChanged: ({ open }) => Msg.SetPopover({ open }) },
            view: (pop) =>
              h.col(
                pop.trigger(h.button.disabled(p.disabled)).children(pop.open ? "[Hide Popover]" : "[Show Popover]"),
                pop.panel(
                  h.box.indent(2).children(
                    h.row.face("highlight").children("Popover content anchored at bottom-start (C-g/q closes)."),
                    h.row(pop.close(h.button).children("[Dismiss]"))
                  )
                )
              )
          }),
          Drawer(h, {
            props: { open: m.drawerOpen, side: "right" },
            onEmit: { OpenChanged: ({ open }) => Msg.SetDrawer({ open }) },
            view: (dr) =>
              h.col(
                dr.trigger(h.button.disabled(p.disabled)).children(dr.open ? "[Close Drawer]" : "[Open Inspector Drawer]"),
                dr.panel(
                  h.box.indent(2).children(
                    h.row.face("font-lock-type-face").children("══ Inspector Drawer (side=right) ══"),
                    h.row("Pairs with h.sideWindow for dedicated Emacs side-window panels."),
                    h.row(dr.close(h.button).children("[Close Drawer]"))
                  )
                )
              )
          }),
          Separator(h),

          h.heading.face("font-lock-keyword-face").children("2. Point-Enter Tooltip & PreviewCard (Move Point Onto Targets!)"),
          Tooltip(h, {
            props: { delayMs: 80, text: "Point-centric tooltip: appears automatically when Emacs point enters!" },
            view: (tt) =>
              h.row(
                tt.trigger(h.span.face("underline")).children("[Move point here for Tooltip]"),
                "  ",
                tt.panel(h.badge.face("highlight").children(tt.text))
              )
          }),
          PreviewCard(h, {
            props: { openDelayMs: 80, closeDelayMs: 80 },
            view: (pc) =>
              h.col(
                h.row(
                  pc.trigger(h.span.face("link")).children("@effect/ui-emacs"),
                  " ",
                  h.span.face("shadow").children("(move point onto the link to reveal PreviewCard)")
                ),
                pc.panel(
                  h.box.indent(2).children(
                    h.row.face("highlight").children("Package @effect/ui-emacs v0.1.0 — 52 kit primitives, Emacs 29.1+, Node & Bun")
                  )
                )
              )
          }),
          Separator(h),

          h.heading.face("font-lock-keyword-face").children("3. Toaster (Emacs Echo Area + Auto-Dismiss Banners)"),
          ToastButtons(h, {
            props: { disabled: p.disabled },
            onEmit: {
              Action: ({ component, detail, event }) =>
                Msg.ForwardAction({ component, event, detail })
            }
          })
        )
    })
  }
})
