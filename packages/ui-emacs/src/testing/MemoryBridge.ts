/**
 * In-memory loopback `EmacsBridge` pair for zero-IPC unit and Play tests.
 *
 * @since 0.1.0
 */
import * as Effect from "effect/Effect"
import type * as Scope from "effect/Scope"
import { PassThrough } from "node:stream"
import * as EmacsBridge from "../EmacsBridge.ts"
import * as Protocol from "../EmacsProtocol.ts"

/**
 * Fake Emacs peer connected to an in-memory `EmacsBridge`.
 *
 * @since 0.1.0
 */
export interface FakeEmacsPeer {
  /** Sends a message from fake Emacs to the TS `EmacsBridge`. */
  readonly sendFromEmacs: (message: Protocol.EmacsToJsMessage) => void
  /** All decoded messages received by fake Emacs from the TS `EmacsBridge`. */
  readonly received: ReadonlyArray<Protocol.JsToEmacsMessage>
  /** Registers a listener invoked whenever JS sends a message to fake Emacs. */
  readonly onReceive: (
    listener: (message: Protocol.JsToEmacsMessage) => void
  ) => () => void
  /** Closes the underlying in-memory streams. */
  readonly close: () => void
}

/**
 * Default Emacs 29.1 capabilities used by {@link sendDefaultHello}.
 *
 * @since 0.1.0
 */
export const defaultCapabilities: Protocol.Capabilities = {
  gui: true,
  childFrame: true,
  ttyChildFrame: false,
  svg: true,
  treesit: true,
  pixelScroll: true
}

/**
 * Creates a connected `{ bridge, peer }` pair over in-memory `PassThrough` streams.
 *
 * @since 0.1.0
 */
export const make = (options?: {
  readonly serverName?: string | undefined
}): Effect.Effect<
  {
    readonly bridge: EmacsBridge.EmacsBridgeShape
    readonly peer: FakeEmacsPeer
  },
  never,
  Scope.Scope
> =>
  Effect.gen(function*() {
    const emacsToJs = new PassThrough()
    const jsToEmacs = new PassThrough()
    const received: Array<Protocol.JsToEmacsMessage> = []
    const listeners = new Set<(message: Protocol.JsToEmacsMessage) => void>()

    let buf = ""
    const onData = (chunk: Buffer | string): void => {
      buf += typeof chunk === "string" ? chunk : chunk.toString("utf8")
      let idx = buf.indexOf("\n")
      while (idx !== -1) {
        const line = buf.slice(0, idx).replace(/\r$/, "")
        buf = buf.slice(idx + 1)
        if (line.length > 0) {
          const decoded = Effect.runSync(Protocol.decodeJsToEmacsLine(line))
          received.push(decoded)
          for (const listener of listeners) {
            listener(decoded)
          }
        }
        idx = buf.indexOf("\n")
      }
    }

    jsToEmacs.on("data", onData)

    const bridge = yield* EmacsBridge.makeFromStreams({
      input: emacsToJs,
      output: jsToEmacs,
      serverName: options?.serverName
    })

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        jsToEmacs.off("data", onData)
        emacsToJs.end()
        jsToEmacs.end()
      })
    )

    const peer: FakeEmacsPeer = {
      sendFromEmacs: (message) => {
        emacsToJs.write(Protocol.encodeEmacsToJsLineSync(message), "utf8")
      },
      received,
      onReceive: (listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
      close: () => {
        emacsToJs.end()
        jsToEmacs.end()
      }
    }

    return { bridge, peer }
  })
