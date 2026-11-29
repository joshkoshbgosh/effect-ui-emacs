import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { spawn, spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as net from "node:net"
import * as os from "node:os"
import * as path from "node:path"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as Protocol from "@effect/ui-emacs/EmacsProtocol"

const emacsBin = process.env.EMACS ?? "emacs"
const hasEmacs = spawnSync(emacsBin, ["--version"], { encoding: "utf8" }).status === 0
const elispDir = path.resolve(import.meta.dirname, "../../../elisp")

describe.skipIf(!hasEmacs)("Emacs batch handshake (live Emacs <-> EmacsBridge)", () => {
  it.effect("completes hello/helloAck and ping RPC with real emacs --batch over Unix socket", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const sockPath = path.join(
          os.tmpdir(),
          `effect-ui-emacs-test-${process.pid}-${Date.now()}.sock`
        )

        const server = net.createServer()
        const socketPromise = new Promise<net.Socket>((resolve, reject) => {
          server.once("connection", resolve)
          server.once("error", reject)
        })

        yield* Effect.promise(
          () =>
            new Promise<void>((resolve, reject) => {
              server.once("error", reject)
              server.listen(sockPath, () => {
                server.off("error", reject)
                resolve()
              })
            })
        )

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            server.close()
            try {
              fs.unlinkSync(sockPath)
            } catch {
              // already removed
            }
          })
        )

        const evalExpr = `(let* ((done nil)
                                (conn (effect-ui-connect-socket "e2e" ${JSON.stringify(sockPath)})))
                            (effect-ui-protocol-register-handler
                             conn "cmd"
                             (lambda (c msg)
                               (when (equal (alist-get 'method msg) "ping")
                                 (effect-ui-protocol-send-cmd-result c (alist-get 'reqId msg) "pong")
                                 (setq done t))))
                            (let ((deadline (+ (float-time) 5.0)))
                              (while (and (not done) (< (float-time) deadline))
                                (accept-process-output (effect-ui-connection-process conn) 0.1)))
                            (delete-process (effect-ui-connection-process conn))
                            (unless done (kill-emacs 1)))`

        const child = spawn(
          emacsBin,
          ["--batch", "-L", elispDir, "-l", "effect-ui", "--eval", evalExpr],
          { stdio: ["ignore", "pipe", "pipe"] }
        )

        let stderr = ""
        child.stderr.on("data", (chunk: Buffer) => {
          stderr += chunk.toString("utf8")
        })

        const exitPromise = new Promise<number | null>((resolve) => {
          child.once("exit", resolve)
        })

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (child.exitCode === null) child.kill()
          })
        )

        const socket = yield* Effect.promise(() => socketPromise)
        const bridge = yield* EmacsBridge.makeFromStreams({
          input: socket,
          output: socket,
          serverName: "e2e-test-server"
        })

        const hello = yield* bridge.hello
        assert.strictEqual(hello.protocol, Protocol.PROTOCOL_VERSION)
        assert.isTrue(hello.emacsVersion.length > 0)

        const pong = yield* bridge.call("m1", "ping", {})
        assert.strictEqual(pong, "pong")

        const exitCode = yield* Effect.promise(() => exitPromise)
        assert.strictEqual(exitCode, 0, `Emacs batch exited with ${exitCode}: ${stderr}`)
      })
    ))
})
