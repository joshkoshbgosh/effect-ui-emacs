/**
 * Unix domain socket daemon transport for `@effect/ui-emacs`.
 *
 * Allows a single long-lived Effect runtime to serve multiple Emacs buffers
 * (and multiple Emacs client connections) sharing `Query` caches, Effect
 * services, `PubSub`/`SubscriptionRef` state, and one `DevToolsHeadless`
 * browser inspector.
 *
 * @since 0.1.0
 */
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Layer from "effect/Layer"
import type * as Scope from "effect/Scope"
import * as fs from "node:fs"
import * as net from "node:net"
import * as os from "node:os"
import * as path from "node:path"
import * as EmacsBridge from "./EmacsBridge.ts"

/**
 * Default per-user Unix domain socket path (`$XDG_RUNTIME_DIR/effect-ui-emacs.sock`
 * or `<tmpdir>/effect-ui-emacs.sock`).
 *
 * @since 0.1.0
 */
export const defaultSocketPath = (): string =>
  path.join(
    process.env["XDG_RUNTIME_DIR"] ?? os.tmpdir(),
    "effect-ui-emacs.sock"
  )

/**
 * Options for {@link listen} and {@link serve}.
 *
 * @since 0.1.0
 */
export interface DaemonOptions {
  readonly socketPath?: string | undefined
  readonly serverName?: string | undefined
}

/**
 * Running Unix domain socket listener bound to a `Scope`.
 *
 * @since 0.1.0
 */
export interface UnixSocketListener {
  readonly socketPath: string
  /** Accepts the next Emacs client connection as a scoped `EmacsBridge`. */
  readonly accept: Effect.Effect<
    EmacsBridge.EmacsBridgeShape,
    EmacsBridge.EmacsBridgeError,
    Scope.Scope
  >
  /**
   * Runs a persistent accept loop, invoking `onClient` in its own forked
   * `Scope` for every Emacs client that connects.
   */
  readonly serve: <R, E>(
    onClient: (
      bridge: EmacsBridge.EmacsBridgeShape
    ) => Effect.Effect<void, E, R | Scope.Scope>
  ) => Effect.Effect<void, EmacsBridge.EmacsBridgeError, R | Scope.Scope>
}

const unlinkQuiet = (filePath: string): void => {
  try {
    fs.unlinkSync(filePath)
  } catch {
    // ignore if absent
  }
}

/**
 * Starts a scoped Unix domain socket server at `options.socketPath` (defaulting
 * to {@link defaultSocketPath}), cleaning up the socket file on scope close.
 *
 * @since 0.1.0
 */
export const listen = (
  options?: DaemonOptions | undefined
): Effect.Effect<UnixSocketListener, EmacsBridge.EmacsBridgeError, Scope.Scope> =>
  Effect.gen(function*() {
    const socketPath = options?.socketPath ?? defaultSocketPath()
    const serverName = options?.serverName ?? "@effect/ui-emacs-daemon"

    unlinkQuiet(socketPath)
    const server = net.createServer()

    const queuedSockets: Array<net.Socket> = []
    const waiters: Array<
      Deferred.Deferred<net.Socket, EmacsBridge.EmacsBridgeError>
    > = []
    let closed = false

    const onConnection = (socket: net.Socket): void => {
      const waiter = waiters.shift()
      if (waiter !== undefined) {
        Deferred.doneUnsafe(waiter, Exit.succeed(socket))
      } else {
        queuedSockets.push(socket)
      }
    }

    const failWaiters = (reason: string): void => {
      if (closed) return
      closed = true
      const err = new EmacsBridge.EmacsBridgeError({
        code: "CLOSED",
        message: reason
      })
      while (waiters.length > 0) {
        const w = waiters.shift()!
        Deferred.doneUnsafe(w, Exit.fail(err))
      }
    }

    server.on("connection", onConnection)
    server.on("close", () => failWaiters("Unix socket server closed"))

    yield* Effect.tryPromise({
      try: () =>
        new Promise<void>((resolve, reject) => {
          server.once("error", reject)
          server.listen(socketPath, () => {
            server.off("error", reject)
            try {
              fs.chmodSync(socketPath, 0o600)
            } catch {
              // best-effort owner-only permissions
            }
            resolve()
          })
        }),
      catch: (error) =>
        new EmacsBridge.EmacsBridgeError({
          code: "WRITE_ERROR",
          message: `Failed to bind Unix socket ${socketPath}: ${String(error)}`
        })
    })

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        failWaiters("Unix socket listener scope closed")
        for (const sock of queuedSockets) {
          sock.destroy()
        }
        queuedSockets.length = 0
        server.off("connection", onConnection)
        server.close()
        unlinkQuiet(socketPath)
      })
    )

    const nextSocket: Effect.Effect<net.Socket, EmacsBridge.EmacsBridgeError> =
      Effect.suspend(() => {
        if (closed) {
          return Effect.fail(
            new EmacsBridge.EmacsBridgeError({
              code: "CLOSED",
              message: "Unix socket server is closed"
            })
          )
        }
        const queued = queuedSockets.shift()
        if (queued !== undefined) return Effect.succeed(queued)
        return Effect.flatMap(
          Deferred.make<net.Socket, EmacsBridge.EmacsBridgeError>(),
          (deferred) => {
            waiters.push(deferred)
            return Deferred.await(deferred)
          }
        )
      })

    const accept: Effect.Effect<
      EmacsBridge.EmacsBridgeShape,
      EmacsBridge.EmacsBridgeError,
      Scope.Scope
    > = Effect.gen(function*() {
      const socket = yield* nextSocket
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          if (!socket.destroyed) socket.end()
        })
      )
      return yield* EmacsBridge.makeFromStreams({
        input: socket,
        output: socket,
        serverName
      })
    })

    const serve = <R, E>(
      onClient: (
        bridge: EmacsBridge.EmacsBridgeShape
      ) => Effect.Effect<void, E, R | Scope.Scope>
    ): Effect.Effect<void, EmacsBridge.EmacsBridgeError, R | Scope.Scope> =>
      Effect.forever(
        Effect.gen(function*() {
          const socket = yield* nextSocket
          yield* Effect.forkChild(
            Effect.scoped(
              Effect.gen(function*() {
                yield* Effect.addFinalizer(() =>
                  Effect.sync(() => {
                    if (!socket.destroyed) socket.end()
                  })
                )
                const bridge = yield* EmacsBridge.makeFromStreams({
                  input: socket,
                  output: socket,
                  serverName
                })
                yield* onClient(bridge)
              })
            ).pipe(Effect.ignore)
          )
        })
      )

    return { socketPath, accept, serve }
  })

/**
 * Layer that binds a Unix socket at `options.socketPath`, waits for one Emacs
 * client to connect, and provides its `EmacsBridge`.
 *
 * @since 0.1.0
 */
export const socketServerLayer = (
  options?: DaemonOptions | undefined
): Layer.Layer<EmacsBridge.EmacsBridge, EmacsBridge.EmacsBridgeError> =>
  Layer.effect(
    EmacsBridge.EmacsBridge,
    Effect.flatMap(listen(options), (listener) => listener.accept)
  )
