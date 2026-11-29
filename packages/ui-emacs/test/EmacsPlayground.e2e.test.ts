import { assert, describe, it } from "@effect/vitest"
import { execFileSync } from "node:child_process"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, "../../..")
const elispDir = path.join(repoRoot, "elisp")
const playgroundEntry = path.join(repoRoot, "examples/playground/src/main.ts")
const emacsBin = process.env["EMACS"] || "emacs"

describe("Live Emacs Playground e2e", () => {
  it("renders Effect UI Studio, switches stories, toggles knobs, and logs live actions in Emacs", () => {
    const evalForm = `
(progn
  (require 'effect-ui)
  (let* ((conn (effect-ui-start-process
                "playground-e2e"
                (list ${JSON.stringify(process.execPath)} ${JSON.stringify(playgroundEntry)})))
         (proc (effect-ui-connection-process conn))
         (wait-for (lambda (pred)
                     (let ((deadline (+ (float-time) 8.0)))
                       (while (and (< (float-time) deadline) (not (funcall pred)))
                         (accept-process-output proc 0.05))))))
    (funcall wait-for (lambda () (get-buffer "*Effect UI Playground*")))
    (let ((buf (get-buffer "*Effect UI Playground*")))
      (with-current-buffer buf
        (funcall wait-for (lambda () (string-match-p "Primitives, Layout" (buffer-string))))
        (unless (and (stringp header-line-format)
                     (string-match-p "Effect UI Studio" header-line-format))
          (error "Missing header-line-format: %S" header-line-format))
        (effect-ui-dom-check-invariants effect-ui-dom--mount)

        ;; Click +15% button in Primitives story and confirm Actions log records it
        (goto-char (point-min))
        (search-forward "+15%")
        (backward-char 2)
        (effect-ui-dom-trigger-at-point "RET")
        (funcall wait-for (lambda () (string-match-p "Progress/Meter" (buffer-string))))

        ;; Toggle Source Snippet with 'v'
        (goto-char (point-min))
        (effect-ui-dom-trigger-at-point "v")
        (funcall wait-for (lambda () (string-match-p "Source Snippet" (buffer-string))))

        ;; Step to next story (Controls) with ']'
        (effect-ui-dom-trigger-at-point "]")
        (funcall wait-for (lambda () (string-match-p "Buttons, Toggles, Radios" (buffer-string))))
        (effect-ui-dom-check-invariants effect-ui-dom--mount)

        ;; Step through remaining stories and verify Composed App renders cleanly
        (dotimes (_ 7)
          (effect-ui-dom-trigger-at-point "]"))
        (funcall wait-for (lambda () (string-match-p "Release & Rollout Workbench" (buffer-string))))
        (effect-ui-dom-check-invariants effect-ui-dom--mount)

        ;; Verify TAB interactive navigation moves point forward
        (goto-char (point-min))
        (effect-ui-next-interactive)
        (unless (> (point) (point-min))
          (error "Expected effect-ui-next-interactive to move point"))

        (princ "PLAYGROUND_OK\\n")))
    (delete-process proc)))
`

    const stdout = execFileSync(
      emacsBin,
      ["--batch", "-Q", "-L", elispDir, "--eval", evalForm],
      { encoding: "utf8", timeout: 20_000 }
    )
    assert.include(stdout, "PLAYGROUND_OK")
  })
})
