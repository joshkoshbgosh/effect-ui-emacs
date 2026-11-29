import * as Command from "@effect/ui/Command"
import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import * as Protocol from "@effect/ui-emacs/EmacsProtocol"
import { MemoryBridge } from "@effect/ui-emacs/testing"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import * as TestClock from "effect/testing/TestClock"

const CounterMessage = UiSchema.TaggedEnum({
  ClickedAdd: { amount: Schema.Number },
  ClickedResetAfterDelay: {},
  CompletedDelayReset: {}
})

const DelayReset = Command.make(
  "DelayReset",
  {},
  () =>
    Effect.sleep("1 second").pipe(
      Effect.as(CounterMessage.CompletedDelayReset())
    )
)

const Counter = Emacs.component({
  name: "Counter",
  model: Schema.Struct({ count: Schema.Number }),
  message: CounterMessage
}).make({
  init: () => ({ count: 0 }),
  update: {
    ClickedAdd: ($, { amount }) => $.evolve({ count: (c) => c + amount }),
    ClickedResetAfterDelay: ($) => $.run(DelayReset.make()),
    CompletedDelayReset: ($) => $.evolve({ count: 0 })
  },
  view: (h, model) =>
    h.col
      .keymap({ r: CounterMessage.ClickedResetAfterDelay() })
      .children(
        h.heading.face("bold").children("Counter"),
        h.row("Count: ", h.span.face("bold").children(String(model.count))),
        h.row(
          h.button
            .attr("id", "dec")
            .on("press", CounterMessage.ClickedAdd({ amount: -1 }))
            .children("[-1]"),
          " ",
          h.button
            .attr("id", "inc")
            .on("press", CounterMessage.ClickedAdd({ amount: 1 }))
            .children("[+1]"),
          " ",
          h.button
            .attr("id", "reset")
            .disabled(h.isRunning(DelayReset))
            .on("press", CounterMessage.ClickedResetAfterDelay())
            .children(h.isRunning(DelayReset) ? "[Resetting...]" : "[Reset]")
        )
      )
})

const findNodeIdByAttr = (
  commits: ReadonlyArray<Protocol.CommitMessage>,
  attr: string,
  value: string
): number | undefined => {
  for (const commit of commits) {
    for (const op of commit.ops) {
      if (op[0] === "setAttr" && op[2] === attr && op[3] === value) {
        return op[1]
      }
    }
  }
  return undefined
}

describe("EmacsHost", () => {
  it.effect("mounts Counter, batches commits, routes events, and runs Commands with TestClock", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const { bridge, peer } = yield* MemoryBridge.make()

        // Send Emacs hello before mounting
        peer.sendFromEmacs({
          op: "hello",
          protocol: Protocol.PROTOCOL_VERSION,
          emacsVersion: "32.0.50",
          caps: MemoryBridge.defaultCapabilities
        })

        const root = yield* EmacsHost.mountEffect(Counter, {}, {
          mountId: "m-counter",
          surface: { kind: "buffer", name: "*Counter*" }
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        yield* Effect.yieldNow

        const commits = () =>
          peer.received.filter(
            (m): m is Protocol.CommitMessage => m.op === "commit"
          )

        assert.isAtLeast(commits().length, 1)
        const incId = findNodeIdByAttr(commits(), "id", "inc")
        const resetId = findNodeIdByAttr(commits(), "id", "reset")
        assert.isDefined(incId)
        assert.isDefined(resetId)

        // Simulate pressing [+1] in Emacs
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-counter",
          nodeId: incId!,
          event: "press",
          payload: { source: "keyboard", key: "RET", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow

        assert.strictEqual(root.model()?.count, 1)
        const hasUpdatedText = commits().some((c) =>
          c.ops.some((op) => op[0] === "setText" && op[2] === "1")
        )
        assert.isTrue(hasUpdatedText)

        // Simulate pressing keymap chord "r" bubbling from inc button to col
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-counter",
          nodeId: incId!,
          event: "key:r",
          payload: { key: "r", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow

        // Advance TestClock 999ms -> still 1; 1ms more -> resets to 0
        yield* TestClock.adjust("999 millis")
        assert.strictEqual(root.model()?.count, 1)
        yield* TestClock.adjust("1 millis")
        yield* Effect.yieldNow
        assert.strictEqual(root.model()?.count, 0)
      })
    ))
})
