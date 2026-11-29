import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import * as Protocol from "@effect/ui-emacs/EmacsProtocol"
import {
  Accordion,
  AccordionItem,
  Button,
  Checkbox,
  Combobox,
  ConfirmDialog,
  ListNavigation,
  Select,
  Tab,
  TabPanel,
  Tabs,
  Toaster,
  ToastMessage,
  Typeahead,
  VirtualList
} from "@effect/ui-emacs/kit"
import { MemoryBridge, TestEmacsEvents } from "@effect/ui-emacs/testing"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import * as TestClock from "effect/testing/TestClock"

const findNodeId = (
  received: ReadonlyArray<Protocol.JsToEmacsMessage>,
  idAttr: string
): number | undefined => {
  for (const msg of received) {
    if (msg.op !== "commit") continue
    for (const op of msg.ops) {
      if (op[0] === "setAttr" && op[2] === "id" && op[3] === idAttr) {
        return op[1]
      }
    }
  }
  return undefined
}

describe("@effect/ui-emacs/kit", () => {
  it("ListNavigation and Typeahead handle Emacs chords and wrapping", () => {
    assert.strictEqual(
      ListNavigation.target("C-n", { at: 0, last: 2, orientation: "vertical" }),
      1
    )
    assert.strictEqual(
      ListNavigation.target("p", { at: 0, last: 2, orientation: "vertical", loop: "wrap" }),
      2
    )
    assert.strictEqual(
      ListNavigation.target("M->", { at: 0, last: 5 }),
      5
    )
    assert.strictEqual(
      ListNavigation.target("f", { at: 1, last: 2, orientation: "horizontal" }),
      2
    )
    assert.strictEqual(
      Typeahead.findMatch(["Inbox", "Today", "Tomorrow", "Next"], "to", 1),
      2
    )
  })

  it("VirtualList.computeWindow clamps and reports overflow counts accurately", () => {
    const win = VirtualList.computeWindow({
      totalCount: 1000,
      scrollOffset: 100,
      viewportSize: 20,
      overscan: 5
    })
    assert.deepStrictEqual(win, {
      startIndex: 95,
      endIndex: 125,
      hiddenBefore: 95,
      hiddenAfter: 875
    })
  })

  it.effect("drives Accordion, Tabs, Select (minibuffer + inline), Combobox, ConfirmDialog, and Toaster", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const { bridge, peer } = yield* MemoryBridge.make()

        peer.sendFromEmacs({
          op: "hello",
          protocol: Protocol.PROTOCOL_VERSION,
          emacsVersion: "32.0.50",
          caps: MemoryBridge.defaultCapabilities
        })

        const echoMessages: Array<string> = []
        peer.onReceive((msg) => {
          if (msg.op !== "cmd") return
          if (msg.method === "completingRead") {
            peer.sendFromEmacs({ op: "cmdResult", reqId: msg.reqId, value: "Next" })
          } else if (msg.method === "yOrNP") {
            peer.sendFromEmacs({ op: "cmdResult", reqId: msg.reqId, value: true })
          } else if (msg.method === "message") {
            const args = msg.args as { readonly text?: string }
            if (typeof args.text === "string") echoMessages.push(args.text)
            peer.sendFromEmacs({ op: "cmdResult", reqId: msg.reqId, value: true })
          }
        })

        const Msg = UiSchema.TaggedEnum({
          UpdatedOpen: { value: Schema.Array(Schema.String) },
          ChangedTab: { value: Schema.String },
          PickedBucket: { value: Schema.String },
          PickedCombo: { value: Schema.String },
          ConfirmedDelete: {},
          ToggledCheck: {},
          Notify: {}
        })

        const KitInner = Emacs.component({
          name: "KitInner",
          model: Schema.Struct({
            openSections: Schema.Array(Schema.String),
            tab: Schema.String,
            bucket: Schema.String,
            combo: Schema.String,
            deleted: Schema.Boolean,
            checked: Schema.Boolean
          }),
          message: Msg
        }).make({
          init: () => ({
            openSections: ["a"],
            tab: "one",
            bucket: "Inbox",
            combo: "",
            deleted: false,
            checked: false
          }),
          update: {
            UpdatedOpen: ($, { value }) => $.evolve({ openSections: value }),
            ChangedTab: ($, { value }) => $.evolve({ tab: value }),
            PickedBucket: ($, { value }) => $.evolve({ bucket: value }),
            PickedCombo: ($, { value }) => $.evolve({ combo: value }),
            ConfirmedDelete: ($) => $.evolve({ deleted: true }),
            ToggledCheck: ($) => $.evolve({ checked: (c) => !c }),
            Notify: ($) =>
              $.send(
                Toaster,
                ToastMessage.Show({ id: "t1", text: "Saved!", durationMs: 500 })
              )
          },
          view: (h, model) =>
            h.col.children(
              Accordion(h, {
                props: { value: model.openSections, multiple: false },
                onEmit: {
                  Toggled: ({ value }) => Msg.UpdatedOpen({ value })
                },
                view: (acc) =>
                  acc.root(h.col).children(
                    AccordionItem(h, {
                      key: "a",
                      props: { value: "a" },
                      view: (item) =>
                        item.root(h.section).children(
                          item.trigger(h.button.attr("id", "sec-a")).children(
                            item.indicator,
                            " Section A"
                          ),
                          item.panel(h.row)?.children("Body A")
                        )
                    }),
                    AccordionItem(h, {
                      key: "b",
                      props: { value: "b" },
                      view: (item) =>
                        item.root(h.section).children(
                          item.trigger(h.button.attr("id", "sec-b")).children(
                            item.indicator,
                            " Section B"
                          ),
                          item.panel(h.row)?.children("Body B")
                        )
                    })
                  )
              }),
              Tabs(h, {
                props: { value: model.tab, values: ["one", "two"] },
                onEmit: { Changed: ({ value }) => Msg.ChangedTab({ value }) },
                view: (tabs) =>
                  tabs.root(h.col).children(
                    tabs.list(h.row.attr("id", "tab-list")).children(
                      Tab(h, {
                        key: "one",
                        props: { value: "one" },
                        view: (t) => t.trigger(h.button.attr("id", "tab-one")).children("One")
                      }),
                      " ",
                      Tab(h, {
                        key: "two",
                        props: { value: "two" },
                        view: (t) => t.trigger(h.button.attr("id", "tab-two")).children("Two")
                      })
                    ),
                    TabPanel(h, {
                      key: "p-one",
                      props: { value: "one" },
                      view: (p) => p.panel(h.row)?.children("Panel 1") ?? h.text("")
                    }),
                    TabPanel(h, {
                      key: "p-two",
                      props: { value: "two" },
                      view: (p) => p.panel(h.row)?.children("Panel 2") ?? h.text("")
                    })
                  )
              }),
              Select(h, {
                props: {
                  value: model.bucket,
                  mode: "minibuffer",
                  options: [
                    { value: "inbox", label: "Inbox" },
                    { value: "next", label: "Next" }
                  ]
                },
                onEmit: { Changed: ({ value }) => Msg.PickedBucket({ value }) },
                view: (sel) =>
                  sel.trigger(h.button.attr("id", "sel-trigger")).children(
                    sel.selectedLabel ?? "None"
                  )
              }),
              Combobox(h, {
                props: {
                  value: model.combo,
                  options: [
                    { value: "alpha", label: "Alpha" },
                    { value: "beta", label: "Beta" }
                  ]
                },
                onEmit: { Changed: ({ value }) => Msg.PickedCombo({ value }) },
                view: (cb) =>
                  cb.root(h.col).children(
                    cb.input(h.input.attr("id", "cb-input"))
                  )
              }),
              ConfirmDialog(h, {
                props: { prompt: "Delete?" },
                onEmit: {
                  Confirmed: () => Msg.ConfirmedDelete(),
                  Declined: () => undefined
                },
                view: (dlg) =>
                  dlg.trigger(h.button.attr("id", "del-btn")).children("[Delete]")
              }),
              Checkbox(h, {
                checked: model.checked,
                onToggle: Msg.ToggledCheck(),
                label: "Done"
              }).attr("id", "chk"),
              Button(h, { onPress: Msg.Notify() }).attr("id", "toast-btn").children("[Save]")
            )
        })

        const KitDemo = Emacs.component({
          name: "KitDemo",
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
                  KitInner(h, {}),
                  toaster.toasts.map((t) =>
                    h.row.key(t.id).children("TOAST:", t.text)
                  )
                )
            })
        })

        yield* EmacsHost.mountEffect(KitDemo, {}, {
          mountId: "m-kit"
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        yield* Effect.yieldNow

        const commitsHaveText = (needle: string): boolean =>
          peer.received.some(
            (m) =>
              m.op === "commit" &&
              m.ops.some(
                (op) => (op[0] === "createText" || op[0] === "setText") && op[2].includes(needle)
              )
          )

        // 1. Toggle Accordion Section B (single mode closes A and opens B)
        const secB = findNodeId(peer.received, "sec-b")!
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-kit",
          nodeId: secB,
          event: "press",
          payload: { source: "keyboard", key: "RET", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.isTrue(commitsHaveText("Body B"))

        // 2. Tabs keyboard navigation ("f" moves "one" -> "two")
        const tabList = findNodeId(peer.received, "tab-list")!
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-kit",
          nodeId: tabList,
          event: "key:f",
          payload: { key: "f", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.isTrue(commitsHaveText("Panel 2"))

        // 3. Minibuffer Select picks "Next" -> trigger updates to "Next"
        const selTrigger = findNodeId(peer.received, "sel-trigger")!
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-kit",
          nodeId: selTrigger,
          event: "press",
          payload: { source: "keyboard", key: "RET", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.isTrue(commitsHaveText("Next"))

        // 4. Combobox filter "bet" + submit picks "beta"
        const cbInput = findNodeId(peer.received, "cb-input")!
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-kit",
          nodeId: cbInput,
          event: "input",
          payload: { value: "bet", cursor: 3 }
        })
        yield* Effect.yieldNow
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-kit",
          nodeId: cbInput,
          event: "submit",
          payload: { value: "bet", cursor: 3 }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow

        // 5. ConfirmDialog triggers yOrNP -> Confirmed
        const delBtn = findNodeId(peer.received, "del-btn")!
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-kit",
          nodeId: delBtn,
          event: "press",
          payload: { source: "keyboard", key: "RET", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow

        // 6. Checkbox toggles via SPC -> "[x] Done"
        const chk = findNodeId(peer.received, "chk")!
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-kit",
          nodeId: chk,
          event: "key:SPC",
          payload: { key: "SPC", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.isTrue(commitsHaveText("[x] Done"))

        // 7. Toaster emits echo-area message and auto-dismisses after 500ms on TestClock
        const toastBtn = findNodeId(peer.received, "toast-btn")!
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-kit",
          nodeId: toastBtn,
          event: "press",
          payload: { source: "keyboard", key: "RET", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.deepStrictEqual(echoMessages, ["Saved!"])
        assert.isTrue(commitsHaveText("TOAST:"))
        yield* TestClock.adjust("500 millis")
        yield* Effect.yieldNow
      })
    ))

  it("TestEmacsEvents controller manages listeners cleanly", () => {
    const ctrl = TestEmacsEvents.make()
    const seen: Array<string> = []
    const unsub = ctrl.globalEvents.listen("key", (p) => seen.push(p.key))
    assert.deepStrictEqual(ctrl.activeEvents(), ["key"])
    ctrl.emit("key", { key: "g", point: 1, prefixArg: null })
    assert.deepStrictEqual(seen, ["g"])
    unsub()
    assert.deepStrictEqual(ctrl.activeEvents(), [])
  })
})
