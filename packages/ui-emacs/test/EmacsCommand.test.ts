import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsCommand from "@effect/ui-emacs/EmacsCommand"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import * as Protocol from "@effect/ui-emacs/EmacsProtocol"
import { MemoryBridge } from "@effect/ui-emacs/testing"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"

const InputRef = Emacs.ref("digits", "input")

const EditorMessage = UiSchema.TaggedEnum({
  TypedDigits: { value: Schema.String },
  RequestedPickBucket: {},
  PickedBucket: { bucket: Schema.Option(Schema.String) },
  RequestedEditNote: {},
  FinishedEditNote: { note: Schema.Option(Schema.String) },
  RequestedFocusInput: {},
  FocusedInput: { found: Schema.Boolean }
})

const Editor = Emacs.component({
  name: "Editor",
  model: Schema.Struct({
    digits: Schema.String,
    bucket: Schema.String,
    note: Schema.String,
    lastFocusFound: Schema.Boolean
  }),
  message: EditorMessage
}).make({
  init: () => ({
    digits: "12",
    bucket: "Inbox",
    note: "hello",
    lastFocusFound: false
  }),
  update: {
    TypedDigits: ($, { value }) =>
      /^\d*$/.test(value) ? $.evolve({ digits: value }) : $.model,
    RequestedPickBucket: ($) =>
      $.run(
        EmacsCommand.completingRead(
          { prompt: "Bucket: ", candidates: ["Inbox", "Today", "Next"] },
          (bucket) => EditorMessage.PickedBucket({ bucket })
        )
      ),
    PickedBucket: ($, { bucket }) =>
      Option.isSome(bucket) ? $.evolve({ bucket: bucket.value }) : $.model,
    RequestedEditNote: ($) =>
      $.run(
        EmacsCommand.editBuffer(
          { content: $.model.note, mode: "markdown-mode", title: "Note" },
          (note) => EditorMessage.FinishedEditNote({ note })
        )
      ),
    FinishedEditNote: ($, { note }) =>
      Option.isSome(note) ? $.evolve({ note: note.value }) : $.model,
    RequestedFocusInput: ($) =>
      $.run(
        EmacsCommand.focus(InputRef, ({ found }) =>
          EditorMessage.FocusedInput({ found })
        )
      ),
    FocusedInput: ($, { found }) => $.evolve({ lastFocusFound: found })
  },
  view: (h, model) =>
    h.col.children(
      h.row(
        "Digits: ",
        h.input
          .ref(InputRef)
          .attr("id", "digits")
          .value(model.digits)
          .on("input", ({ value }) => EditorMessage.TypedDigits({ value }))
      ),
      h.row(
        "Bucket: ",
        h.button
          .attr("id", "pick")
          .on("press", EditorMessage.RequestedPickBucket())
          .children(model.bucket)
      ),
      h.row(
        "Note: ",
        h.button
          .attr("id", "edit")
          .on("press", EditorMessage.RequestedEditNote())
          .children(model.note)
      ),
      h.button
        .attr("id", "focusBtn")
        .on("press", EditorMessage.RequestedFocusInput())
        .children("[Focus]")
    )
})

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

describe("EmacsCommand & controlled inline input", () => {
  it.effect("handles completingRead, C-g cancellation, editBuffer, focus ref, and controlled value revert", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const { bridge, peer } = yield* MemoryBridge.make()

        peer.sendFromEmacs({
          op: "hello",
          protocol: Protocol.PROTOCOL_VERSION,
          emacsVersion: "32.0.50",
          caps: MemoryBridge.defaultCapabilities
        })

        let pickCallCount = 0
        peer.onReceive((msg) => {
          if (msg.op !== "cmd") return
          if (msg.method === "completingRead") {
            pickCallCount += 1
            if (pickCallCount === 1) {
              peer.sendFromEmacs({
                op: "cmdResult",
                reqId: msg.reqId,
                value: "Today"
              })
            } else {
              peer.sendFromEmacs({
                op: "cmdCancel",
                reqId: msg.reqId,
                reason: "quit"
              })
            }
          } else if (msg.method === "editBuffer") {
            peer.sendFromEmacs({
              op: "cmdResult",
              reqId: msg.reqId,
              value: "Updated markdown note"
            })
          } else if (msg.method === "focus") {
            peer.sendFromEmacs({
              op: "cmdResult",
              reqId: msg.reqId,
              value: true
            })
          }
        })

        const root = yield* EmacsHost.mountEffect(Editor, {}, {
          mountId: "m-ed"
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        yield* Effect.yieldNow

        const digitsId = findNodeId(peer.received, "digits")!
        const pickId = findNodeId(peer.received, "pick")!
        const editId = findNodeId(peer.received, "edit")!
        const focusId = findNodeId(peer.received, "focusBtn")!

        // 1. Accepted controlled edit ("123")
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-ed",
          nodeId: digitsId,
          event: "input",
          payload: { value: "123", cursor: 3 }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.strictEqual(root.model()?.digits, "123")

        // 2. Rejected controlled edit ("123a") -> EmacsHost reverts Emacs back to "123"
        const commitsBeforeRevert = peer.received.length
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-ed",
          nodeId: digitsId,
          event: "input",
          payload: { value: "123a", cursor: 4 }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.strictEqual(root.model()?.digits, "123")
        const revertOps = peer.received
          .slice(commitsBeforeRevert)
          .filter((m): m is Protocol.CommitMessage => m.op === "commit")
          .flatMap((c) => c.ops)
        assert.isTrue(
          revertOps.some(
            (op) => op[0] === "setProp" && op[1] === digitsId && op[2] === "value" && op[3] === "123"
          )
        )

        // 3. completingRead -> "Today", then C-g cancellation -> keeps "Today"
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-ed",
          nodeId: pickId,
          event: "press",
          payload: { source: "keyboard", key: "RET", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.strictEqual(root.model()?.bucket, "Today")

        peer.sendFromEmacs({
          op: "event",
          mountId: "m-ed",
          nodeId: pickId,
          event: "press",
          payload: { source: "keyboard", key: "RET", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.strictEqual(root.model()?.bucket, "Today")

        // 4. editBuffer -> "Updated markdown note"
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-ed",
          nodeId: editId,
          event: "press",
          payload: { source: "keyboard", key: "RET", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.strictEqual(root.model()?.note, "Updated markdown note")

        // 5. focus ref Command -> resolves found: true
        peer.sendFromEmacs({
          op: "event",
          mountId: "m-ed",
          nodeId: focusId,
          event: "press",
          payload: { source: "keyboard", key: "RET", point: 1, prefixArg: null }
        })
        yield* Effect.yieldNow
        yield* Effect.yieldNow
        assert.strictEqual(root.model()?.lastFocusFound, true)
      })
    ))
})
