import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import * as Protocol from "@effect/ui-emacs/EmacsProtocol"
import * as EmacsSubscription from "@effect/ui-emacs/EmacsSubscription"
import { MemoryBridge } from "@effect/ui-emacs/testing"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"

const SubMsg = UiSchema.TaggedEnum({
  Refreshed: {},
  Resized: { cols: Schema.Number, rows: Schema.Number },
  ThemeChanged: { themes: Schema.Array(Schema.String) },
  BufferKilled: {}
})

const Dashboard = Emacs.component({
  name: "Dashboard",
  model: Schema.Struct({
    refreshes: Schema.Number,
    cols: Schema.Number,
    rows: Schema.Number,
    theme: Schema.String,
    killed: Schema.Boolean
  }),
  message: SubMsg
}).make({
  init: () => ({ refreshes: 0, cols: 80, rows: 24, theme: "default", killed: false }),
  update: {
    Refreshed: ($) => $.evolve({ refreshes: (n) => n + 1 }),
    Resized: ($, { cols, rows }) => $.evolve({ cols, rows }),
    ThemeChanged: ($, { themes }) => $.evolve({ theme: themes[0] ?? "none" }),
    BufferKilled: ($) => $.evolve({ killed: true })
  },
  subscriptions: () => [
    EmacsSubscription.shortcuts([
      { key: "g", message: SubMsg.Refreshed() },
      { key: "C-c r", message: SubMsg.Refreshed() }
    ]),
    EmacsSubscription.onResize(({ cols, rows }) => SubMsg.Resized({ cols, rows })),
    EmacsSubscription.onThemeChange(({ themes }) => SubMsg.ThemeChanged({ themes })),
    EmacsSubscription.onBufferKill(SubMsg.BufferKilled())
  ],
  view: (h, model) =>
    h.col.children(
      h.headerLine("Dashboard (", String(model.refreshes), ")"),
      h.row("Size: ", String(model.cols), "x", String(model.rows))
    )
})

describe("EmacsSubscription", () => {
  it.effect("registers global subs with Emacs and delivers globalEvents into update", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const { bridge, peer } = yield* MemoryBridge.make()

        peer.sendFromEmacs({
          op: "hello",
          protocol: Protocol.PROTOCOL_VERSION,
          emacsVersion: "32.0.50",
          caps: MemoryBridge.defaultCapabilities
        })

        const root = yield* EmacsHost.mountEffect(Dashboard, {}, {
          mountId: "m-sub"
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        yield* Effect.yieldNow

        const subs = peer.received.filter(
          (m): m is Protocol.SubMessage => m.op === "sub" && m.active
        )
        const keySub = subs.find((s) => s.event === "key")
        assert.isDefined(keySub)
        assert.deepStrictEqual(keySub?.spec, { chords: ["g", "C-c r"] })
        assert.isTrue(subs.some((s) => s.event === "resize"))
        assert.isTrue(subs.some((s) => s.event === "themeChange"))
        assert.isTrue(subs.some((s) => s.event === "bufferKill"))

        peer.sendFromEmacs({
          op: "globalEvent",
          mountId: "m-sub",
          event: "key",
          payload: { key: "g", point: 1, prefixArg: null }
        })
        peer.sendFromEmacs({
          op: "globalEvent",
          mountId: "m-sub",
          event: "resize",
          payload: { cols: 140, rows: 50 }
        })
        peer.sendFromEmacs({
          op: "globalEvent",
          mountId: "m-sub",
          event: "themeChange",
          payload: { themes: ["modus-vivendi"] }
        })
        peer.sendFromEmacs({
          op: "globalEvent",
          mountId: "m-sub",
          event: "bufferKill",
          payload: {}
        })

        yield* Effect.yieldNow
        yield* Effect.yieldNow

        assert.deepStrictEqual(root.model(), {
          refreshes: 1,
          cols: 140,
          rows: 50,
          theme: "modus-vivendi",
          killed: true
        })
      })
    ))
})
