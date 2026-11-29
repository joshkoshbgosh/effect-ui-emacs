/**
 * Transport and RPC multiplexing layer between `@effect/ui-emacs` and Emacs.
 *
 * Abstracting the wire transport behind `EmacsBridge` allows the exact same
 * `EmacsHost` and `EmacsCommand` layers to run over:
 * - stdio pipes (subprocess mode: Emacs spawns a Bun/Node script),
 * - Unix domain sockets (shared local daemon mode hosting multiple buffers), or
 * - in-memory streams / queues (zero-IPC unit and Play tests).
 *
 * @since 0.1.0
 */
import * as Context from "effect/Context"
import * as Data from "effect/Data"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import type * as Scope from "effect/Scope"
import type { Readable, Writable } from "node:stream"
import * as Protocol from "./EmacsProtocol.ts"

/**
 * Error raised when communicating with Emacs fails, is cancelled, or returns
 * an application-level RPC error.
 *
 * @since 0.1.0
 */
export class EmacsBridgeError extends Data.TaggedError("EmacsBridgeError")<{
  readonly code:
    | "CLOSED"
    | "CANCELLED"
    | "PROTOCOL_MISMATCH"
    | "DECODE_ERROR"
    | "WRITE_ERROR"
    | "RPC_ERROR"
  readonly message: string
  readonly rpcCode?: string | undefined
}> {}

/**
 * Event delivered to a mount listener (`event` or `globalEvent`).
 *
 * @since 0.1.0
 */
export type MountEventMessage =
  | Protocol.EventMessage
  | Protocol.GlobalEventMessage

/**
 * Shape of the `EmacsBridge` Effect service.
 *
 * @since 0.1.0
 */
export interface EmacsBridgeShape {
  /** Resolves once Emacs completes the initial `hello` handshake. */
  readonly hello: Effect.Effect<Protocol.HelloMessage, EmacsBridgeError>

  /** Sends a validated protocol message asynchronously. */
  readonly send: (
    message: Protocol.JsToEmacsMessage
  ) => Effect.Effect<void, EmacsBridgeError>

  /**
   * Sends a protocol message synchronously (used inside `Renderer.Host.commit`
   * to flush batched DOM mutations without awaiting).
   */
  readonly sendSync: (message: Protocol.JsToEmacsMessage) => void

  /**
   * Issues a correlated `cmd` RPC to Emacs and awaits `cmdResult`.
   * Interrupting the calling Effect fiber automatically sends `cmdCancel`.
   */
  readonly call: (
    mountId: string,
    method: string,
    args?: unknown
  ) => Effect.Effect<unknown, EmacsBridgeError>

  /** Subscribes to `event` and `globalEvent` messages for a specific `mountId`. */
  readonly onMountEvent: (
    mountId: string,
    listener: (message: MountEventMessage) => void
  ) => () => void

  /** Subscribes to all decoded incoming messages from Emacs (for debugging/tests). */
  readonly onMessage: (
    listener: (message: Protocol.EmacsToJsMessage) => void
  ) => () => void
}

/**
 * The `EmacsBridge` Effect service tag.
 *
 * @since 0.1.0
 */
export class EmacsBridge extends Context.Service<
  EmacsBridge,
  EmacsBridgeShape
>()("@effect/ui-emacs/EmacsBridge") {}

/**
 * Options for {@link makeFromStreams}.
 *
 * @since 0.1.0
 */
export interface StreamBridgeOptions {
  readonly input: Readable
  readonly output: Writable
  readonly serverName?: string | undefined
  readonly onDecodeError?: ((error: Protocol.ProtocolDecodeError) => void) | undefined
}

/**
 * Creates a scoped `EmacsBridge` over any Node/Bun `Readable` + `Writable` pair
 * (stdio pipes, child process pipes, Unix domain sockets, or `PassThrough` streams).
 *
 * Automatically responds to Emacs's `hello` with `helloAck`, resolves pending
 * RPC `Deferred`s, routes mount events, and fails in-flight RPCs on close.
 *
 * @since 0.1.0
 */
export const makeFromStreams = (
  options: StreamBridgeOptions
): Effect.Effect<EmacsBridgeShape, never, Scope.Scope> =>
  Effect.gen(function*() {
    const serverName = options.serverName ?? "@effect/ui-emacs"
    const helloDeferred = yield* Deferred.make<
      Protocol.HelloMessage,
      EmacsBridgeError
    >()

    let nextReqId = 1
    let closed = false
    let buffer = ""

    const pending = new Map<
      string,
      Deferred.Deferred<unknown, EmacsBridgeError>
    >()
    const mountListeners = new Map<
      string,
      Set<(message: MountEventMessage) => void>
    >()
    const allListeners = new Set<(message: Protocol.EmacsToJsMessage) => void>()

    const writeRaw = (message: Protocol.JsToEmacsMessage): void => {
      if (closed) return
      const line = Protocol.encodeJsToEmacsLineSync(message)
      options.output.write(line, "utf8")
    }

    const failAllPending = (reason: string): void => {
      if (closed) return
      closed = true
      const err = new EmacsBridgeError({ code: "CLOSED", message: reason })
      Deferred.doneUnsafe(helloDeferred, Exit.fail(err))
      for (const [, deferred] of pending) {
        Deferred.doneUnsafe(deferred, Exit.fail(err))
      }
      pending.clear()
    }

    const handleMessage = (message: Protocol.EmacsToJsMessage): void => {
      for (const listener of allListeners) {
        listener(message)
      }

      switch (message.op) {
        case "hello": {
          if (message.protocol !== Protocol.PROTOCOL_VERSION) {
            const err = new EmacsBridgeError({
              code: "PROTOCOL_MISMATCH",
              message: `Unsupported Emacs protocol version ${message.protocol}; expected ${Protocol.PROTOCOL_VERSION}`
            })
            Deferred.doneUnsafe(helloDeferred, Exit.fail(err))
            return
          }
          writeRaw({
            op: "helloAck",
            protocol: Protocol.PROTOCOL_VERSION,
            server: serverName
          })
          Deferred.doneUnsafe(helloDeferred, Exit.succeed(message))
          return
        }

        case "event":
        case "globalEvent": {
          const listeners = mountListeners.get(message.mountId)
          if (listeners !== undefined) {
            for (const listener of listeners) {
              listener(message)
            }
          }
          return
        }

        case "cmdResult": {
          const deferred = pending.get(message.reqId)
          if (deferred !== undefined) {
            pending.delete(message.reqId)
            Deferred.doneUnsafe(deferred, Exit.succeed(message.value))
          }
          return
        }

        case "cmdCancel": {
          const deferred = pending.get(message.reqId)
          if (deferred !== undefined) {
            pending.delete(message.reqId)
            Deferred.doneUnsafe(
              deferred,
              Exit.fail(
                new EmacsBridgeError({
                  code: "CANCELLED",
                  message: `Command ${message.reqId} cancelled: ${message.reason}`
                })
              )
            )
          }
          return
        }

        case "cmdError": {
          const deferred = pending.get(message.reqId)
          if (deferred !== undefined) {
            pending.delete(message.reqId)
            Deferred.doneUnsafe(
              deferred,
              Exit.fail(
                new EmacsBridgeError({
                  code: "RPC_ERROR",
                  rpcCode: message.code,
                  message: message.message
                })
              )
            )
          }
          return
        }
      }
    }

    const onData = (chunk: Buffer | string): void => {
      buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8")
      let newlineIdx = buffer.indexOf("\n")
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).replace(/\r$/, "")
        buffer = buffer.slice(newlineIdx + 1)
        if (line.length > 0) {
          const decoded = Effect.runSyncExit(Protocol.decodeEmacsToJsLine(line))
          if (decoded._tag === "Success") {
            handleMessage(decoded.value)
          } else if (options.onDecodeError !== undefined) {
            const failure = decoded.cause
            options.onDecodeError(
              new Protocol.ProtocolDecodeError({
                line,
                reason: String(failure)
              })
            )
          }
        }
        newlineIdx = buffer.indexOf("\n")
      }
    }

    const onEnd = (): void => {
      failAllPending("Emacs transport stream closed")
    }

    const onError = (error: Error): void => {
      failAllPending(`Emacs transport error: ${error.message}`)
    }

    options.input.on("data", onData)
    options.input.on("end", onEnd)
    options.input.on("close", onEnd)
    options.input.on("error", onError)

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        options.input.off("data", onData)
        options.input.off("end", onEnd)
        options.input.off("close", onEnd)
        options.input.off("error", onError)
        failAllPending("EmacsBridge scope closed")
      })
    )

    const send = (
      message: Protocol.JsToEmacsMessage
    ): Effect.Effect<void, EmacsBridgeError> =>
      Effect.suspend(() => {
        if (closed) {
          return Effect.fail(
            new EmacsBridgeError({
              code: "CLOSED",
              message: "Cannot send message: EmacsBridge is closed"
            })
          )
        }
        return Effect.try({
          try: () => {
            writeRaw(message)
          },
          catch: (error) =>
            new EmacsBridgeError({
              code: "WRITE_ERROR",
              message: String(error)
            })
        })
      })

    const sendSync = (message: Protocol.JsToEmacsMessage): void => {
      writeRaw(message)
    }

    const call = (
      mountId: string,
      method: string,
      args: unknown = {}
    ): Effect.Effect<unknown, EmacsBridgeError> =>
      Effect.gen(function*() {
        if (closed) {
          return yield* Effect.fail(
            new EmacsBridgeError({
              code: "CLOSED",
              message: `Cannot call ${method}: EmacsBridge is closed`
            })
          )
        }
        const reqId = `r${nextReqId++}`
        const deferred = yield* Deferred.make<unknown, EmacsBridgeError>()
        pending.set(reqId, deferred)
        yield* send({
          op: "cmd",
          reqId,
          mountId,
          method,
          args: args as typeof Protocol.CmdMessage.Type["args"]
        })
        return yield* Deferred.await(deferred).pipe(
          Effect.onInterrupt(() =>
            Effect.sync(() => {
              if (pending.delete(reqId) && !closed) {
                writeRaw({ op: "cmdCancel", reqId })
              }
            })
          )
        )
      })

    const onMountEvent = (
      mountId: string,
      listener: (message: MountEventMessage) => void
    ): (() => void) => {
      let set = mountListeners.get(mountId)
      if (set === undefined) {
        set = new Set()
        mountListeners.set(mountId, set)
      }
      set.add(listener)
      return () => {
        const current = mountListeners.get(mountId)
        if (current !== undefined) {
          current.delete(listener)
          if (current.size === 0) mountListeners.delete(mountId)
        }
      }
    }

    const onMessage = (
      listener: (message: Protocol.EmacsToJsMessage) => void
    ): (() => void) => {
      allListeners.add(listener)
      return () => {
        allListeners.delete(listener)
      }
    }

    return {
      hello: Deferred.await(helloDeferred),
      send,
      sendSync,
      call,
      onMountEvent,
      onMessage
    }
  })

/**
 * Layer providing `EmacsBridge` over `process.stdin` and `process.stdout`
 * (standard subprocess mode when Emacs spawns the app).
 *
 * @since 0.1.0
 */
export const stdioLayer = (options?: {
  readonly serverName?: string | undefined
}): Layer.Layer<EmacsBridge> =>
  Layer.merge(
    Layer.effect(
      EmacsBridge,
      makeFromStreams({
        input: process.stdin,
        output: process.stdout,
        serverName: options?.serverName
      })
    ),
    Layer.succeed(Logger.LogToStderr, true)
  )

/**
 * Layer providing `EmacsBridge` over an explicit stream pair.
 *
 * @since 0.1.0
 */
export const streamLayer = (
  options: StreamBridgeOptions
): Layer.Layer<EmacsBridge> =>
  Layer.effect(EmacsBridge, makeFromStreams(options))
