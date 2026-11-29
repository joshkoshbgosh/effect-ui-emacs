import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as Protocol from "@effect/ui-emacs/EmacsProtocol"
import { MemoryBridge } from "@effect/ui-emacs/testing"

describe("EmacsBridge", () => {
  it.effect("completes hello -> helloAck handshake and routes mount events", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const { bridge, peer } = yield* MemoryBridge.make({
          serverName: "test-server"
        })

        const receivedEvents: Array<EmacsBridge.MountEventMessage> = []
        const unsubscribe = bridge.onMountEvent("m1", (evt) => {
          receivedEvents.push(evt)
        })

        peer.sendFromEmacs({
          op: "hello",
          protocol: Protocol.PROTOCOL_VERSION,
          emacsVersion: "32.0.50",
          caps: MemoryBridge.defaultCapabilities
        })

        const hello = yield* bridge.hello
        assert.strictEqual(hello.emacsVersion, "32.0.50")
        assert.deepStrictEqual(peer.received[0], {
          op: "helloAck",
          protocol: Protocol.PROTOCOL_VERSION,
          server: "test-server"
        })

        peer.sendFromEmacs({
          op: "event",
          mountId: "m1",
          nodeId: 4,
          event: "press",
          payload: { key: "RET" }
        })

        // Allow PassThrough data callback to flush
        yield* Effect.yieldNow
        assert.strictEqual(receivedEvents.length, 1)
        assert.strictEqual(receivedEvents[0]?.op, "event")
        unsubscribe()
      })
    ))

  it.effect("correlates cmd RPC calls and sends cmdCancel on fiber interruption", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const { bridge, peer } = yield* MemoryBridge.make()

        // 1. Successful RPC call
        const stopResponder = peer.onReceive((msg) => {
          if (msg.op === "cmd" && msg.method === "completingRead") {
            peer.sendFromEmacs({
              op: "cmdResult",
              reqId: msg.reqId,
              value: "Today"
            })
          }
        })

        const picked = yield* bridge.call("m1", "completingRead", {
          prompt: "Bucket: ",
          candidates: ["Today", "Next"]
        })
        assert.strictEqual(picked, "Today")
        stopResponder()

        // 2. Interrupted RPC call emits cmdCancel
        const hangingFiber = yield* Effect.forkChild(
          bridge.call("m1", "readString", { prompt: "Name: " })
        )
        yield* Effect.yieldNow
        yield* Fiber.interrupt(hangingFiber)
        yield* Effect.yieldNow

        const cancelMsg = peer.received.find((m) => m.op === "cmdCancel")
        assert.isDefined(cancelMsg)
      })
    ))

  it.effect("rejects incompatible protocol versions during handshake", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const { bridge, peer } = yield* MemoryBridge.make()
        peer.sendFromEmacs({
          op: "hello",
          protocol: "9.9",
          emacsVersion: "29.1",
          caps: MemoryBridge.defaultCapabilities
        })
        const exit = yield* Effect.exit(bridge.hello)
        assert.strictEqual(exit._tag, "Failure")
      })
    ))
})
