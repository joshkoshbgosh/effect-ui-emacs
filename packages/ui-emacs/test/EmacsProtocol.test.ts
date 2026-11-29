import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Protocol from "@effect/ui-emacs/EmacsProtocol"

describe("EmacsProtocol", () => {
  it.effect("round-trips JS -> Emacs commit messages over NDJSON", () =>
    Effect.gen(function*() {
      const msg: Protocol.JsToEmacsMessage = {
        op: "commit",
        mountId: "m1",
        seq: 1,
        ops: [
          ["createEl", 1, "section"],
          ["createText", 2, "Hello Emacs"],
          ["setProp", 1, "face", "bold"],
          ["setEvents", 1, { press: { preventDefault: "always" } }, { a: "archive" }],
          ["insertBefore", 1, 2, null],
          ["insertBefore", 0, 1, null],
          ["setHead", { title: "*Hello*" }]
        ]
      }
      const line = yield* Protocol.encodeJsToEmacsLine(msg)
      assert.isTrue(line.endsWith("\n"))
      const decoded = yield* Protocol.decodeJsToEmacsLine(line.trimEnd())
      assert.deepStrictEqual(decoded, msg)
    }))

  it.effect("decodes Emacs -> JS hello message with progressive capabilities", () =>
    Effect.gen(function*() {
      const line = JSON.stringify({
        op: "hello",
        protocol: "0.1",
        emacsVersion: "32.0.50",
        caps: {
          gui: true,
          childFrame: true,
          ttyChildFrame: true,
          svg: true,
          treesit: true,
          pixelScroll: true
        }
      })
      const decoded = yield* Protocol.decodeEmacsToJsLine(line)
      assert.strictEqual(decoded.op, "hello")
      if (decoded.op === "hello") {
        assert.strictEqual(decoded.emacsVersion, "32.0.50")
        assert.strictEqual(decoded.caps.ttyChildFrame, true)
      }
    }))

  it.effect("fails with ProtocolDecodeError on malformed JSON", () =>
    Effect.gen(function*() {
      const exit = yield* Effect.exit(Protocol.decodeEmacsToJsLine("{bad json"))
      assert.strictEqual(exit._tag, "Failure")
    }))
})
