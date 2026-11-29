import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import * as Protocol from "@effect/ui-emacs/EmacsProtocol"
import {
  addDays,
  addMonths,
  AlertDialog,
  arrayMove,
  Autocomplete,
  Avatar,
  Calendar,
  CheckboxGroup,
  CheckboxGroupItem,
  classifyMeter,
  ContextMenu,
  DateField,
  DatePicker,
  DirectionProvider,
  Dismissal,
  Drawer,
  Field,
  Fieldset,
  FileDrop,
  Form,
  formatBar,
  formatOtpSlots,
  formatTrack,
  initialsOf,
  Input,
  Menu,
  Menubar,
  Meter,
  monthGrid,
  NavigationLinks,
  NavigationMenu,
  NumberField,
  OTPField,
  Popover,
  Positioning,
  PreviewCard,
  Progress,
  Radio,
  RadioGroup,
  RangeCalendar,
  sanitizeOtp,
  ScrollArea,
  Separator,
  Slider,
  SortableList,
  Switch,
  Toggle,
  ToggleGroup,
  ToggleGroupItem,
  Toolbar,
  Tooltip,
  VirtualKeyboard
} from "@effect/ui-emacs/kit"
import { MemoryBridge } from "@effect/ui-emacs/testing"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import * as TestClock from "effect/testing/TestClock"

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

describe("@effect/ui-emacs/kit full 52-module coverage", () => {
  it("Group A pure helpers: Dismissal, Positioning, Avatar, Progress, Meter, VirtualKeyboard", () => {
    assert.strictEqual(Dismissal.reasonForKey("C-g"), "escape")
    assert.strictEqual(Dismissal.reasonForKey("q"), "quit")
    assert.isUndefined(Dismissal.reasonForKey("q", { includeQuitKey: false }))

    // Positioning flips from bottom to top when near bottom viewport edge
    const pos = Positioning.compute({
      anchor: { x: 10, y: 180, width: 40, height: 20 },
      floating: { width: 50, height: 60 },
      viewport: { width: 200, height: 200 },
      side: "bottom"
    })
    assert.strictEqual(pos.side, "top")
    assert.strictEqual(pos.y, 120)

    assert.strictEqual(initialsOf("Ada Lovelace"), "AL")
    assert.strictEqual(formatBar(0.5, 4), "[██░░]")
    assert.strictEqual(classifyMeter({ value: 85, low: 30, high: 70, optimum: 90 }), "optimum")
    assert.strictEqual(classifyMeter({ value: 10, low: 30, high: 70, optimum: 90 }), "critical")
    assert.deepStrictEqual(VirtualKeyboard.closed, { open: false, height: 0 })
    assert.strictEqual(formatTrack(50, 0, 100, 5), "━━●──")
    assert.strictEqual(sanitizeOtp("12a-3456", 4), "1234")
    assert.strictEqual(formatOtpSlots("42", 4), "[ 4 ] [ 2 ] [ _ ] [ _ ]")
    assert.deepStrictEqual(arrayMove(["a", "b", "c"], 0, 2), ["b", "c", "a"])
    assert.strictEqual(addDays("2026-02-28", 1), "2026-03-01")
    assert.strictEqual(addMonths("2026-01-31", 1), "2026-02-28")
    const grid = monthGrid(2026, 11)
    assert.isAtLeast(grid.length, 5)
    assert.strictEqual(grid[0]?.length, 7)
  })

  it.effect("Groups B & C: Switch, Toggle, ToggleGroup, CheckboxGroup, RadioGroup, Slider, Toolbar, Form/Field/Fieldset, NumberField, OTPField, FileDrop", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const { bridge, peer } = yield* MemoryBridge.make()
        peer.sendFromEmacs({
          op: "hello",
          protocol: Protocol.PROTOCOL_VERSION,
          emacsVersion: "32.0.50",
          caps: MemoryBridge.defaultCapabilities
        })

        peer.onReceive((msg) => {
          if (msg.op === "cmd" && msg.method === "readFileName") {
            peer.sendFromEmacs({ op: "cmdResult", reqId: msg.reqId, value: "/tmp/demo.org" })
          }
        })

        const Msg = UiSchema.TaggedEnum({
          Switched: { checked: Schema.Boolean },
          Toggled: { pressed: Schema.Boolean },
          ToggleGroupChanged: { value: Schema.Array(Schema.String) },
          ChecksChanged: { value: Schema.Array(Schema.String) },
          RadioChanged: { value: Schema.String },
          SliderChanged: { value: Schema.Number },
          NumChanged: { value: Schema.NullOr(Schema.Number) },
          OtpChanged: { value: Schema.String },
          OtpDone: { value: Schema.String },
          FilePicked: { path: Schema.String },
          FormSubmitted: {}
        })

        const ControlsApp = Emacs.component({
          name: "ControlsApp",
          model: Schema.Struct({
            sw: Schema.Boolean,
            tog: Schema.Boolean,
            tg: Schema.Array(Schema.String),
            checks: Schema.Array(Schema.String),
            radio: Schema.String,
            slider: Schema.Number,
            num: Schema.NullOr(Schema.Number),
            otp: Schema.String,
            otpCompleted: Schema.Boolean,
            file: Schema.String,
            submits: Schema.Number
          }),
          message: Msg
        }).make({
          init: () => ({
            sw: false,
            tog: false,
            tg: [],
            checks: ["a"],
            radio: "r1",
            slider: 50,
            num: 10,
            otp: "",
            otpCompleted: false,
            file: "",
            submits: 0
          }),
          update: {
            Switched: ($, { checked }) => $.evolve({ sw: checked }),
            Toggled: ($, { pressed }) => $.evolve({ tog: pressed }),
            ToggleGroupChanged: ($, { value }) => $.evolve({ tg: value }),
            ChecksChanged: ($, { value }) => $.evolve({ checks: value }),
            RadioChanged: ($, { value }) => $.evolve({ radio: value }),
            SliderChanged: ($, { value }) => $.evolve({ slider: value }),
            NumChanged: ($, { value }) => $.evolve({ num: value }),
            OtpChanged: ($, { value }) => $.evolve({ otp: value }),
            OtpDone: ($) => $.evolve({ otpCompleted: true }),
            FilePicked: ($, { path }) => $.evolve({ file: path }),
            FormSubmitted: ($) => $.evolve({ submits: (n) => n + 1 })
          },
          view: (h, m) =>
            DirectionProvider(h, {
              props: { direction: "ltr" },
              view: (dir) =>
                dir.root(h.col).children(
                  h.row(
                    Avatar(h, { name: "Grace Hopper" }),
                    " ",
                    Progress(h, { value: m.slider }),
                    " ",
                    Meter(h, { value: m.slider, low: 20, high: 80, optimum: 50 })
                  ),
                  Separator(h),
                  Switch(h, {
                    props: { checked: m.sw },
                    onEmit: { Changed: ({ checked }) => Msg.Switched({ checked }) },
                    view: (s) => s.root(h.button.attr("id", "sw")).children(s.glyph)
                  }),
                  Toggle(h, {
                    props: { pressed: m.tog },
                    onEmit: { PressedChanged: ({ pressed }) => Msg.Toggled({ pressed }) },
                    view: (t) => t.button(h.button.attr("id", "tog")).children("Bold")
                  }),
                  ToggleGroup(h, {
                    props: { value: m.tg, multiple: true },
                    onEmit: { Changed: ({ value }) => Msg.ToggleGroupChanged({ value }) },
                    view: (g) =>
                      g.root(h.row).children(
                        ToggleGroupItem(h, {
                          key: "i",
                          props: { value: "italic" },
                          view: (item) => item.button(h.button.attr("id", "tgi")).children("I")
                        })
                      )
                  }),
                  CheckboxGroup(h, {
                    props: { value: m.checks, allValues: ["a", "b"] },
                    onEmit: { Changed: ({ value }) => Msg.ChecksChanged({ value }) },
                    view: (cg) =>
                      cg.root(h.col).children(
                        cg.selectAll(h.button.attr("id", "chk-all")).children("All"),
                        CheckboxGroupItem(h, {
                          key: "b",
                          props: { value: "b" },
                          view: (ci) => ci.control(h.button.attr("id", "chk-b")).children(ci.glyph)
                        })
                      )
                  }),
                  RadioGroup(h, {
                    props: { value: m.radio, values: ["r1", "r2"] },
                    onEmit: { Changed: ({ value }) => Msg.RadioChanged({ value }) },
                    view: (rg) =>
                      rg.root(h.row.attr("id", "rg")).children(
                        Radio(h, {
                          key: "r2",
                          props: { value: "r2" },
                          view: (r) => r.control(h.button.attr("id", "r2")).children(r.glyph)
                        })
                      )
                  }),
                  Slider(h, {
                    props: { value: m.slider, min: 0, max: 100, step: 5 },
                    onEmit: { Changed: ({ value }) => Msg.SliderChanged({ value }) },
                    view: (sl) => sl.control(h.row.attr("id", "sl")).children(sl.track)
                  }),
                  Toolbar(h, {
                    props: { count: 2 },
                    view: (tb) => tb.root(h.row).children(tb.item(0)(h.button).children("A"))
                  }),
                  Form(h, {
                    props: { errors: {} },
                    onEmit: { Submitted: () => Msg.FormSubmitted() },
                    view: (form) =>
                      form.root(h.col).children(
                        Fieldset(h, {
                          props: {},
                          view: (fs) =>
                            fs.root(h.col).children(
                              fs.legend(h.row).children("Settings"),
                              Field(h, {
                                props: { name: "age" },
                                view: (fld) =>
                                  fld.root(h.col).children(
                                    fld.label(h.span).children("Age"),
                                    fld.control(Input(h, { value: "10" }))
                                  )
                              })
                            )
                        }),
                        NumberField(h, {
                          props: { value: m.num, min: 0, max: 20, step: 2 },
                          onEmit: { Changed: ({ value }) => Msg.NumChanged({ value }) },
                          view: (nf) =>
                            nf.root(h.row).children(
                              nf.increment(h.button.attr("id", "nf-inc")).children("+")
                            )
                        }),
                        OTPField(h, {
                          props: { value: m.otp, length: 4 },
                          onEmit: {
                            Changed: ({ value }) => Msg.OtpChanged({ value }),
                            Completed: ({ value }) => Msg.OtpDone({ value })
                          },
                          view: (otp) => otp.root(h.row).children(otp.input(h.input.attr("id", "otp")))
                        }),
                        FileDrop(h, {
                          props: { prompt: "Pick file: " },
                          onEmit: { Picked: ({ path }) => Msg.FilePicked({ path }) },
                          view: (fd) => fd.zone(h.button.attr("id", "file")).children("Choose")
                        }),
                        form.submit(h.button.attr("id", "submit")).children("Submit")
                      )
                  })
                )
            })
        })

        const root = yield* EmacsHost.mountEffect(ControlsApp, {}, {
          mountId: "m-bc"
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        yield* Effect.yieldNow

        const fire = (idAttr: string, event: string, payload: Protocol.EventMessage["payload"]) => {
          const id = findNodeId(peer.received, idAttr)!
          peer.sendFromEmacs({ op: "event", mountId: "m-bc", nodeId: id, event, payload })
        }

        const ret = { source: "keyboard", key: "RET", point: 1, prefixArg: null } as const
        fire("sw", "press", ret)
        fire("tog", "press", ret)
        fire("tgi", "press", ret)
        fire("chk-all", "press", ret)
        fire("r2", "press", ret)
        fire("sl", "key:+", { key: "+", point: 1, prefixArg: null })
        fire("nf-inc", "press", ret)
        fire("otp", "input", { value: "9876", cursor: 4 })
        fire("file", "press", ret)
        fire("submit", "press", ret)

        yield* Effect.yieldNow
        yield* Effect.yieldNow
        yield* Effect.yieldNow

        const model = root.model()!
        assert.strictEqual(model.sw, true)
        assert.strictEqual(model.tog, true)
        assert.deepStrictEqual(model.tg, ["italic"])
        assert.deepStrictEqual(model.checks, ["a", "b"])
        assert.strictEqual(model.radio, "r2")
        assert.strictEqual(model.slider, 55)
        assert.strictEqual(model.num, 12)
        assert.strictEqual(model.otp, "9876")
        assert.strictEqual(model.otpCompleted, true)
        assert.strictEqual(model.file, "/tmp/demo.org")
        assert.strictEqual(model.submits, 1)
      })
    ))

  it.effect("Groups D, E & F: AlertDialog, Popover, PreviewCard, Tooltip, Drawer, Menu, ContextMenu, Menubar, Nav, Autocomplete, ScrollArea, SortableList, Calendar, RangeCalendar, DateField, DatePicker", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const { bridge, peer } = yield* MemoryBridge.make()
        peer.sendFromEmacs({
          op: "hello",
          protocol: Protocol.PROTOCOL_VERSION,
          emacsVersion: "32.0.50",
          caps: MemoryBridge.defaultCapabilities
        })

        peer.onReceive((msg) => {
          if (msg.op === "cmd" && msg.method === "completingRead") {
            peer.sendFromEmacs({ op: "cmdResult", reqId: msg.reqId, value: "Archive" })
          }
        })

        const Msg = UiSchema.TaggedEnum({
          AlertOpen: { open: Schema.Boolean },
          AlertConfirmed: {},
          PopOpen: { open: Schema.Boolean },
          DrawerOpen: { open: Schema.Boolean },
          MenuOpen: { open: Schema.Boolean },
          MenuAct: { id: Schema.String },
          NavTo: { to: Schema.String },
          AutoChanged: { value: Schema.String },
          Scrolled: { offset: Schema.Number },
          Sorted: { items: Schema.Array(Schema.String) },
          PickedDate: { date: Schema.String },
          RangeChanged: { start: Schema.NullOr(Schema.String), end: Schema.NullOr(Schema.String) },
          FieldDateChanged: { value: Schema.String }
        })

        const OverlayDateApp = Emacs.component({
          name: "OverlayDateApp",
          model: Schema.Struct({
            alertOpen: Schema.Boolean,
            confirmed: Schema.Boolean,
            popOpen: Schema.Boolean,
            drawerOpen: Schema.Boolean,
            menuOpen: Schema.Boolean,
            lastAction: Schema.String,
            route: Schema.String,
            auto: Schema.String,
            scroll: Schema.Number,
            items: Schema.Array(Schema.String),
            date: Schema.String,
            rangeStart: Schema.NullOr(Schema.String),
            rangeEnd: Schema.NullOr(Schema.String)
          }),
          message: Msg
        }).make({
          init: () => ({
            alertOpen: true,
            confirmed: false,
            popOpen: false,
            drawerOpen: false,
            menuOpen: false,
            lastAction: "",
            route: "/home",
            auto: "",
            scroll: 0,
            items: ["first", "second", "third"],
            date: "2026-11-29",
            rangeStart: null,
            rangeEnd: null
          }),
          update: {
            AlertOpen: ($, { open }) => $.evolve({ alertOpen: open }),
            AlertConfirmed: ($) => $.evolve({ confirmed: true }),
            PopOpen: ($, { open }) => $.evolve({ popOpen: open }),
            DrawerOpen: ($, { open }) => $.evolve({ drawerOpen: open }),
            MenuOpen: ($, { open }) => $.evolve({ menuOpen: open }),
            MenuAct: ($, { id }) => $.evolve({ lastAction: id }),
            NavTo: ($, { to }) => $.evolve({ route: to }),
            AutoChanged: ($, { value }) => $.evolve({ auto: value }),
            Scrolled: ($, { offset }) => $.evolve({ scroll: offset }),
            Sorted: ($, { items }) => $.evolve({ items }),
            PickedDate: ($, { date }) => $.evolve({ date }),
            RangeChanged: ($, { end, start }) => $.evolve({ rangeStart: start, rangeEnd: end }),
            FieldDateChanged: ($, { value }) => $.evolve({ date: value })
          },
          view: (h, m) =>
            h.col.children(
              AlertDialog(h, {
                props: { open: m.alertOpen },
                onEmit: {
                  OpenChanged: ({ open }) => Msg.AlertOpen({ open }),
                  Confirmed: () => Msg.AlertConfirmed(),
                  Cancelled: () => undefined
                },
                view: (ad) =>
                  ad.panel(h.row)?.children(
                    ad.confirm(h.button.attr("id", "ad-ok")).children("OK")
                  ) ?? h.text("")
              }),
              Popover(h, {
                props: { open: m.popOpen },
                onEmit: { OpenChanged: ({ open }) => Msg.PopOpen({ open }) },
                view: (pop) =>
                  h.col.children(
                    pop.trigger(h.button.attr("id", "pop-trig")).children("Pop"),
                    pop.panel(h.row)?.children("Content")
                  )
              }),
              PreviewCard(h, {
                props: { openDelayMs: 200 },
                view: (pc) =>
                  h.col.children(
                    pc.trigger(h.span.attr("id", "pc-trig")).children("Hover"),
                    pc.panel(h.row)?.children("PreviewBody")
                  )
              }),
              Tooltip(h, {
                props: { text: "Helpful tip", delayMs: 100 },
                view: (tt) =>
                  h.col.children(
                    tt.trigger(h.span.attr("id", "tt-trig")).children("Info"),
                    tt.panel(h.row)?.children(tt.text)
                  )
              }),
              Drawer(h, {
                props: { open: m.drawerOpen, side: "right" },
                onEmit: { OpenChanged: ({ open }) => Msg.DrawerOpen({ open }) },
                view: (dr) =>
                  h.col.children(
                    dr.trigger(h.button.attr("id", "dr-trig")).children("Drawer"),
                    dr.panel(h.row)?.children("Side")
                  )
              }),
              Menu(h, {
                props: { open: m.menuOpen, items: [{ id: "arch", label: "Archive" }] },
                onEmit: {
                  OpenChanged: ({ open }) => Msg.MenuOpen({ open }),
                  Activated: ({ id }) => Msg.MenuAct({ id })
                },
                view: (menu) =>
                  h.col.children(
                    menu.trigger(h.button.attr("id", "menu-trig")).children("Menu"),
                    menu.panel(h.col)?.children(
                      menu.items.map((it) =>
                        menu.item(it).button(h.button.key(it.id)).children(it.label)
                      )
                    )
                  )
              }),
              ContextMenu(h, {
                props: { items: [{ id: "arch", label: "Archive" }] },
                onEmit: { Activated: ({ id }) => Msg.MenuAct({ id }) },
                view: (cm) => cm.target(h.row.attr("id", "ctx-target")).children("Row")
              }),
              Menubar(h, {
                props: { menus: ["File", "Edit"] },
                view: (mb) => mb.root(h.row).children(mb.trigger("File")(h.button).children("File"))
              }),
              NavigationLinks(h, {
                props: { current: m.route },
                onEmit: { Navigated: ({ to }) => Msg.NavTo({ to }) },
                view: (nav) => nav.root(h.row).children(nav.link("/settings").el(h.button.attr("id", "nav-set")).children("Settings"))
              }),
              NavigationMenu(h, {
                props: { sections: ["Docs"] },
                view: (nm) => nm.root(h.row).children(nm.trigger("Docs")(h.button).children("Docs"))
              }),
              Autocomplete(h, {
                props: { value: m.auto, suggestions: ["Emacs", "Effect"] },
                onEmit: {
                  ValueChanged: ({ value }) => Msg.AutoChanged({ value }),
                  Submitted: () => undefined
                },
                view: (ac) => ac.root(h.row).children(ac.input(h.input.attr("id", "ac-in")))
              }),
              ScrollArea(h, {
                props: { totalLines: 100, viewportLines: 20 },
                onEmit: { Scrolled: ({ offset }) => Msg.Scrolled({ offset }) },
                view: (sa) => sa.viewport(h.col.attr("id", "sa")).children(h.row("Scroll"))
              }),
              SortableList(h, {
                props: { items: m.items },
                onEmit: { Reordered: ({ items }) => Msg.Sorted({ items }) },
                view: (sl) =>
                  sl.root(h.col).children(
                    sl.items.map((id, idx) =>
                      sl.item(id, idx).row(h.row.key(id).attr("id", `sort-${id}`)).children(id)
                    )
                  )
              }),
              Calendar(h, {
                props: { value: m.date },
                onEmit: { Selected: ({ date }) => Msg.PickedDate({ date }) },
                view: (cal) => cal.grid(h.col.attr("id", "cal")).children(h.row(cal.monthLabel))
              }),
              RangeCalendar(h, {
                props: { value: { start: m.rangeStart, end: m.rangeEnd }, initialFocusedDate: "2026-11-10" },
                onEmit: { Changed: ({ value }) => Msg.RangeChanged({ start: value.start, end: value.end }) },
                view: (rc) => rc.grid(h.col.attr("id", "rcal")).children(h.row(rc.monthLabel))
              }),
              DateField(h, {
                props: { value: m.date },
                onEmit: { Changed: ({ value }) => Msg.FieldDateChanged({ value }) },
                view: (df) => df.root(h.row.attr("id", "df")).children(df.value)
              }),
              DatePicker(h, {
                props: { value: m.date },
                onEmit: { Changed: ({ value }) => Msg.PickedDate({ date: value }) },
                view: (dp) => dp.trigger(h.button.attr("id", "dp")).children(dp.value ?? "")
              })
            )
        })

        const root = yield* EmacsHost.mountEffect(OverlayDateApp, {}, {
          mountId: "m-def"
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        yield* Effect.yieldNow

        const fire = (idAttr: string, event: string, payload: Protocol.EventMessage["payload"]) => {
          const id = findNodeId(peer.received, idAttr)!
          peer.sendFromEmacs({ op: "event", mountId: "m-def", nodeId: id, event, payload })
        }

        const ret = { source: "keyboard", key: "RET", point: 1, prefixArg: null } as const
        fire("ad-ok", "press", ret)
        fire("pop-trig", "press", ret)
        fire("dr-trig", "press", ret)
        fire("ctx-target", "key:C-c .", { key: "C-c .", point: 1, prefixArg: null })
        fire("nav-set", "press", ret)
        fire("ac-in", "input", { value: "Em", cursor: 2 })
        fire("sa", "key:C-v", { key: "C-v", point: 1, prefixArg: null })
        fire("sort-first", "key:M-<down>", { key: "M-<down>", point: 1, prefixArg: null })
        fire("cal", "key:f", { key: "f", point: 1, prefixArg: null })
        yield* Effect.yieldNow
        fire("cal", "press", ret)
        fire("rcal", "press", ret)
        fire("pc-trig", "pointEnter", { point: 1 })
        yield* TestClock.adjust("200 millis")
        yield* Effect.yieldNow
        yield* Effect.yieldNow

        const model = root.model()!
        assert.strictEqual(model.confirmed, true)
        assert.strictEqual(model.alertOpen, false)
        assert.strictEqual(model.popOpen, true)
        assert.strictEqual(model.drawerOpen, true)
        assert.strictEqual(model.lastAction, "arch")
        assert.strictEqual(model.route, "/settings")
        assert.strictEqual(model.auto, "Em")
        assert.strictEqual(model.scroll, 18)
        assert.deepStrictEqual(model.items, ["second", "first", "third"])
        assert.strictEqual(model.date, "2026-11-30")
        assert.strictEqual(model.rangeStart, "2026-11-10")
      })
    ))
})
