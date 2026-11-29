/**
 * The Emacs host for `@effect/ui`: maintains a synchronous JS shadow tree for
 * `Renderer.Host<ShadowNode>`, coalesces mutations into atomic NDJSON `commit`
 * batches over `EmacsBridge`, routes incoming Emacs events back to component
 * handlers, and manages mount/unmount lifecycles.
 *
 * @since 0.1.0
 */
import type * as Component from "@effect/ui/Component"
import * as Renderer from "@effect/ui/Renderer"
import type * as View from "@effect/ui/View"
import * as Context from "effect/Context"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Equal from "effect/Equal"
import * as Exit from "effect/Exit"
import * as Layer from "effect/Layer"
import type * as AsyncResult from "effect/reactivity/AsyncResult"
import type * as Scope from "effect/Scope"
import * as Emacs from "./Emacs.ts"
import * as EmacsBridge from "./EmacsBridge.ts"
import type * as Protocol from "./EmacsProtocol.ts"
import * as EmacsSubscription from "./EmacsSubscription.ts"

/**
 * Passes when a root component renders Emacs elements or is host-neutral,
 * and otherwise names the host its vocabulary requires.
 *
 * @since 0.1.0
 */
export type EmacsRoot<V> = [Renderer.HostOf<V>] extends [Emacs.Host]
  ? unknown
  : {
    readonly "EmacsHost.mount shows Emacs elements. This root's vocabulary needs":
      Renderer.HostOf<V>
  }

/**
 * Options accepted by {@link mountEffect}, {@link mount}, and {@link run}.
 *
 * @since 0.1.0
 */
export interface MountOptions<
  V extends View.Elements,
  RF = never,
  Events = unknown
> {
  /** Custom mount ID for protocol multiplexing (auto-generated if omitted). */
  readonly mountId?: string | undefined
  /** Target Emacs surface (defaults to a read-only buffer named `*Effect-UI*`). */
  readonly surface?: Protocol.SurfaceSpec | undefined
  /** Whether to wait for Emacs's initial `hello` handshake before mounting (default `true`). */
  readonly waitForHello?: boolean | undefined
  /** Keep the Emacs buffer open when unmounting (default `false`). */
  readonly keepBuffer?: boolean | undefined
  /** Callback invoked when `EmacsHost.quit()` is triggered. */
  readonly onQuit?: (() => void) | undefined
  /** Receives the root's emitted events in emission order. */
  readonly onEmit?: ((event: Events) => void) | undefined
  readonly fallback?:
    | ((
      failure: AsyncResult.Failure<never, unknown>,
      h: View.WithTags<never, {}, V>
    ) => View.Content<never, RF>)
    | undefined
  readonly query?: Renderer.QueryOptions | undefined
  readonly head?: boolean | undefined
}

interface EventEntry {
  handlers: Readonly<Record<string, View.Handler<unknown, any>>>
  options: Readonly<Record<string, View.EventOptions>>
  dispatch: Renderer.Dispatch
}

/**
 * Synchronous JS shadow tree node maintained by `EmacsHost` so `parentOf` and
 * `nextOf` are O(1) without IPC round-trips.
 *
 * @since 0.1.0
 */
export class ShadowNode implements Emacs.EmacsNode {
  readonly id: number
  readonly kind: "element" | "text" | "container"
  readonly tag: string
  parent: ShadowNode | undefined = undefined
  readonly children: Array<ShadowNode> = []
  text: string
  readonly attrs = new Map<string, string>()
  readonly props = new Map<string, unknown>()
  events: EventEntry | undefined = undefined
  lastEventsWireKey: string | undefined = undefined

  constructor(
    id: number,
    kind: "element" | "text" | "container",
    tag: string,
    text = ""
  ) {
    this.id = id
    this.kind = kind
    this.tag = tag
    this.text = text
  }
}

const controlledProps: ReadonlySet<string> = new Set(["value"])

const toJsonValue = (value: unknown): typeof Protocol.CmdMessage.Type["args"] => {
  if (value === undefined) return null
  return value as typeof Protocol.CmdMessage.Type["args"]
}

const detachFromParent = (node: ShadowNode): void => {
  const parent = node.parent
  if (parent === undefined) return
  const index = parent.children.indexOf(node)
  if (index >= 0) parent.children.splice(index, 1)
  node.parent = undefined
}

const collectSubtreeIds = (node: ShadowNode, out: Array<number>): void => {
  out.push(node.id)
  for (const child of node.children) {
    collectSubtreeIds(child, out)
  }
}

/**
 * Handle returned by {@link makeHost} containing the `Renderer.Host`, shadow
 * root node, and event-dispatch wiring.
 *
 * @since 0.1.0
 */
export interface EmacsHostInstance {
  readonly mountId: string
  readonly root: ShadowNode
  readonly host: Renderer.Host<ShadowNode>
  readonly hostService: Context.Service.Shape<typeof Emacs.Host>
  readonly globalEvents: EmacsSubscription.GlobalEvents
  readonly dispatchEvent: (message: Protocol.EventMessage) => boolean
  readonly dispose: () => void
}

/**
 * Builds a low-level `Renderer.Host<ShadowNode>` bound to `bridge` and `mountId`.
 *
 * @since 0.1.0
 */
export const makeHost = (
  bridge: EmacsBridge.EmacsBridgeShape,
  mountId: string,
  options?: {
    readonly onQuit?: (() => void) | undefined
  }
): EmacsHostInstance => {
  let nextId = 1
  let seq = 0
  let lastTitle: string | null | undefined = undefined

  const root = new ShadowNode(0, "element", "root")
  const nodesById = new Map<number, ShadowNode>([[0, root]])
  const detached = new Set<ShadowNode>()
  const wantedValue = new WeakMap<ShadowNode, string>()
  const clientValue = new WeakMap<ShadowNode, string>()
  const pendingRevert = new Set<ShadowNode>()
  let revertScheduled = false
  let pendingOps: Array<Protocol.MutationOp> = []

  const flushOps = (): void => {
    if (pendingOps.length === 0) return
    const ops = pendingOps
    pendingOps = []
    seq += 1
    bridge.sendSync({
      op: "commit",
      mountId,
      seq,
      ops
    })
  }

  const flushReverts = (): void => {
    revertScheduled = false
    for (const node of pendingRevert) {
      if (nodesById.get(node.id) !== node) continue
      const wanted = wantedValue.get(node)
      if (wanted !== undefined && clientValue.get(node) !== wanted) {
        clientValue.set(node, wanted)
        pendingOps.push(["setProp", node.id, "value", wanted])
      }
    }
    pendingRevert.clear()
    flushOps()
  }

  const scheduleRevert = (node: ShadowNode): void => {
    pendingRevert.add(node)
    if (!revertScheduled) {
      revertScheduled = true
      queueMicrotask(flushReverts)
    }
  }

  const host: Renderer.Host<ShadowNode> = {
    createElement(tag) {
      const id = nextId++
      const node = new ShadowNode(id, "element", tag)
      nodesById.set(id, node)
      pendingOps.push(["createEl", id, tag])
      return node
    },

    createText(text) {
      const id = nextId++
      const node = new ShadowNode(id, "text", "#text", text)
      nodesById.set(id, node)
      pendingOps.push(["createText", id, text])
      return node
    },

    createContainer() {
      const id = nextId++
      const node = new ShadowNode(id, "container", "#container")
      nodesById.set(id, node)
      pendingOps.push(["createContainer", id])
      return node
    },

    setText(node, text) {
      if (node.text === text) return
      node.text = text
      pendingOps.push(["setText", node.id, text])
    },

    setAttr(node, name, value) {
      const current = node.attrs.get(name)
      if (current === value) return
      if (value === undefined) node.attrs.delete(name)
      else node.attrs.set(name, value)
      pendingOps.push(["setAttr", node.id, name, value ?? null])
    },

    setProp(node, name, value) {
      if (name === "value" && (node.tag === "input" || node.tag === "textarea")) {
        if (value === undefined) {
          wantedValue.delete(node)
          if (!node.props.has(name)) return
          node.props.delete(name)
          pendingOps.push(["setProp", node.id, name, null])
          return
        }
        const nextStr = String(value)
        wantedValue.set(node, nextStr)
        node.props.set(name, nextStr)
        if (clientValue.get(node) === nextStr) {
          // Emacs already displays this exact value (accepted user keystroke).
          return
        }
        clientValue.set(node, nextStr)
        pendingOps.push(["setProp", node.id, name, nextStr])
        return
      }
      const had = node.props.has(name)
      const current = node.props.get(name)
      if (value === undefined) {
        if (!had) return
        node.props.delete(name)
        pendingOps.push(["setProp", node.id, name, null])
        return
      }
      if (had && Equal.equals(current, value)) return
      node.props.set(name, value)
      pendingOps.push(["setProp", node.id, name, toJsonValue(value)])
    },

    insertBefore(parent, node, ref) {
      detached.delete(node)
      detachFromParent(node)
      node.parent = parent
      if (ref === undefined) {
        parent.children.push(node)
      } else {
        const idx = parent.children.indexOf(ref)
        if (idx < 0) parent.children.push(node)
        else parent.children.splice(idx, 0, node)
      }
      pendingOps.push(["insertBefore", parent.id, node.id, ref?.id ?? null])
    },

    remove(node) {
      detachFromParent(node)
      detached.add(node)
      pendingOps.push(["remove", node.id])
    },

    removeChildren(parent, nodes) {
      for (const node of nodes) {
        if (node.parent === parent) {
          node.parent = undefined
          detached.add(node)
        }
      }
      parent.children.length = 0
      pendingOps.push(["removeChildren", parent.id])
    },

    parentOf(node) {
      return node.parent
    },

    nextOf(node) {
      const parent = node.parent
      if (parent === undefined) return undefined
      const idx = parent.children.indexOf(node)
      return idx >= 0 ? parent.children[idx + 1] : undefined
    },

    setEvents(node, handlers, dispatch, eventOptions) {
      node.events = { handlers, dispatch, options: eventOptions }

      const eventsSpec: Record<string, Protocol.EventOptionsWire> = {}
      let keymapSpec: Record<string, string> | null = null

      const names = Object.keys(handlers).sort()
      for (const name of names) {
        if (name.startsWith("key:")) {
          const chord = name.slice(4)
          keymapSpec ??= {}
          keymapSpec[chord] = name
        } else {
          const opt = eventOptions[name]
          eventsSpec[name] = opt?.preventDefault !== undefined
            ? { preventDefault: opt.preventDefault }
            : {}
        }
      }

      const wireKey = JSON.stringify([eventsSpec, keymapSpec])
      if (wireKey !== node.lastEventsWireKey) {
        node.lastEventsWireKey = wireKey
        pendingOps.push(["setEvents", node.id, eventsSpec, keymapSpec])
      }
    },

    elements: [Emacs.name],
    controlled: controlledProps,
    runsMounts: true,

    commit() {
      if (detached.size > 0) {
        const toFree: Array<number> = []
        for (const node of detached) {
          if (node.parent === undefined) {
            collectSubtreeIds(node, toFree)
          }
        }
        for (const id of toFree) {
          nodesById.delete(id)
        }
        detached.clear()
      }
      flushOps()
    },

    head(head) {
      const rawTitle = (head as { readonly title?: string | undefined } | undefined)
        ?.title
      const nextTitle = rawTitle ?? null
      if (nextTitle !== lastTitle) {
        lastTitle = nextTitle
        pendingOps.push(["setHead", { title: nextTitle }])
        flushOps()
      }
    }
  }

  const dispatchEvent = (message: Protocol.EventMessage): boolean => {
    const targetNode = nodesById.get(message.nodeId)
    if (
      targetNode !== undefined &&
      message.event === "input" &&
      (targetNode.tag === "input" || targetNode.tag === "textarea") &&
      typeof message.payload === "object" &&
      message.payload !== null &&
      "value" in message.payload &&
      typeof (message.payload as { readonly value?: unknown }).value === "string"
    ) {
      clientValue.set(
        targetNode,
        (message.payload as { readonly value: string }).value
      )
    }

    let handled = false
    let current = targetNode
    while (current !== undefined) {
      const entry = current.events
      if (entry !== undefined) {
        const handler = entry.handlers[message.event]
        if (handler !== undefined) {
          handled = entry.dispatch(message.event, handler, message.payload)
          break
        }
      }
      current = current.parent
    }

    if (
      targetNode !== undefined &&
      message.event === "input" &&
      wantedValue.has(targetNode)
    ) {
      scheduleRevert(targetNode)
    }

    return handled
  }

  interface GlobalEntry {
    readonly listener: (payload: any) => void
    readonly spec: Readonly<Record<string, unknown>> | undefined
  }

  const globalListeners = new Map<string, Set<GlobalEntry>>()

  const syncGlobalSub = (event: string): void => {
    const entries = globalListeners.get(event)
    const active = entries !== undefined && entries.size > 0
    if (event === "key") {
      const chords = new Set<string>()
      if (entries !== undefined) {
        for (const entry of entries) {
          const list = entry.spec?.["chords"]
          if (Array.isArray(list)) {
            for (const c of list) {
              if (typeof c === "string") chords.add(c)
            }
          }
        }
      }
      bridge.sendSync({
        op: "sub",
        mountId,
        event,
        active,
        spec: { chords: Array.from(chords) }
      })
    } else {
      bridge.sendSync({
        op: "sub",
        mountId,
        event,
        active
      })
    }
  }

  const globalEvents: EmacsSubscription.GlobalEvents = {
    listen(event, listener, spec) {
      let set = globalListeners.get(event)
      if (set === undefined) {
        set = new Set()
        globalListeners.set(event, set)
      }
      const entry: GlobalEntry = { listener, spec }
      set.add(entry)
      syncGlobalSub(event)
      return () => {
        const current = globalListeners.get(event)
        if (current !== undefined) {
          current.delete(entry)
          if (current.size === 0) globalListeners.delete(event)
          syncGlobalSub(event)
        }
      }
    }
  }

  const unsubscribe = bridge.onMountEvent(mountId, (msg) => {
    if (msg.op === "event") {
      dispatchEvent(msg)
    } else if (msg.op === "globalEvent") {
      const set = globalListeners.get(msg.event)
      if (set !== undefined) {
        for (const entry of set) {
          entry.listener(msg.payload)
        }
      }
    }
  })

  const hostService: Context.Service.Shape<typeof Emacs.Host> = {
    mountId,
    gotoNode: (node) =>
      Effect.asVoid(bridge.call(mountId, "gotoNode", { nodeId: node.id })),
    focus: (node) =>
      Effect.asVoid(bridge.call(mountId, "focus", { nodeId: node.id })),
    measure: (node) =>
      Effect.map(
        bridge.call(mountId, "measure", { nodeId: node.id }),
        (res) => (res as Emacs.NodeRect | null) ?? null
      ),
    call: (method, args) => bridge.call(mountId, method, args ?? {}),
    quit: () =>
      Effect.sync(() => {
        options?.onQuit?.()
      })
  }

  return {
    mountId,
    root,
    host,
    hostService,
    globalEvents,
    dispatchEvent,
    dispose: unsubscribe
  }
}

let nextMountCounter = 1

/**
 * Mounts an Emacs component tree onto `EmacsBridge` for the lifetime of the
 * current `Scope`, sending `mount` on acquire and `unmount` on release.
 *
 * @since 0.1.0
 */
export const mountEffect = <
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never,
  RP = never
>(
  component:
    & Component.Members<Name, Props, Model, Msg, Events, R, V, any>
    & EmacsRoot<V>,
  props: Props | Effect.Effect<Props, never, RP>,
  options?: MountOptions<V, RF, Events> | undefined
): Effect.Effect<
  Renderer.Root<Model, Msg, Props>,
  EmacsBridge.EmacsBridgeError,
  Exclude<R | RF | RP, Emacs.Host> | EmacsBridge.EmacsBridge | Scope.Scope
> =>
  Effect.gen(function*() {
    const bridge = yield* EmacsBridge.EmacsBridge
    if (options?.waitForHello !== false) {
      yield* bridge.hello
    }

    const mountId = options?.mountId ?? `m${nextMountCounter++}`
    const surface: Protocol.SurfaceSpec = options?.surface ?? {
      kind: "buffer",
      name: "*Effect-UI*",
      display: "switch",
      readOnly: true,
      majorMode: "effect-ui-mode"
    }

    yield* bridge.send({ op: "mount", mountId, surface })

    const instance = makeHost(bridge, mountId, { onQuit: options?.onQuit })

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        instance.dispose()
        bridge.sendSync({
          op: "unmount",
          mountId,
          keepBuffer: options?.keepBuffer ?? false
        })
      })
    )

    const ctx = Context.make(Renderer.Renderer, { host: instance.host }).pipe(
      Context.add(Emacs.Host, instance.hostService),
      Context.add(EmacsSubscription.GlobalEvents, instance.globalEvents)
    )

    return yield* Effect.provideContext(
      Renderer.mount(component as any, props as any, instance.root, options),
      ctx
    )
  }) as any

/**
 * A Layer that mounts `component` onto `EmacsBridge` for as long as the Layer
 * is alive.
 *
 * @since 0.1.0
 */
export const mount = <
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never,
  RP = never
>(
  component:
    & Component.Members<Name, Props, Model, Msg, Events, R, V, any>
    & EmacsRoot<V>,
  props: Props | Effect.Effect<Props, never, RP>,
  options?: MountOptions<V, RF, Events> | undefined
): Layer.Layer<
  never,
  EmacsBridge.EmacsBridgeError,
  Exclude<R | RF | RP, Emacs.Host> | EmacsBridge.EmacsBridge
> => Layer.effectDiscard(mountEffect(component, props, options)) as any

/**
 * Runs an Emacs application until `Emacs.Host.quit()` is invoked or the
 * underlying Scope is interrupted.
 *
 * @since 0.1.0
 */
export const run = <
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never,
  RP = never
>(
  component:
    & Component.Members<Name, Props, Model, Msg, Events, R, V, any>
    & EmacsRoot<V>,
  props: Props | Effect.Effect<Props, never, RP>,
  options?: MountOptions<V, RF, Events> | undefined
): Effect.Effect<
  void,
  EmacsBridge.EmacsBridgeError,
  Exclude<R | RF | RP, Emacs.Host> | EmacsBridge.EmacsBridge
> =>
  Effect.scoped(
    Effect.gen(function*() {
      const done = yield* Deferred.make<void>()
      yield* mountEffect(component, props, {
        ...options,
        onQuit: () => {
          options?.onQuit?.()
          Deferred.doneUnsafe(done, Exit.void)
        }
      })
      yield* Deferred.await(done)
    })
  ) as any
