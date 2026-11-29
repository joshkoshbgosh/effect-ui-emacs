;;; effect-ui-dom-test.el --- ERT tests for effect-ui-dom -*- lexical-binding: t; -*-

;;; Code:

(require 'ert)
(require 'effect-ui)

(defun effect-ui-dom-test--make-mount ()
  "Create a test connection and mount with captured outgoing lines."
  (let* ((sent '())
         (conn (effect-ui-connection-create
                :send-fn (lambda (line) (push line sent))))
         (_ (effect-ui-dom-attach-handlers conn))
         (mount (effect-ui-dom-create-mount
                 conn "m1" '((kind . "buffer") (name . "*effect-ui-test*")))))
    (list conn mount (lambda () (nreverse (copy-sequence sent))))))

(ert-deftest effect-ui-dom-basic-render-and-invariants ()
  "Render nested col/heading/row/button tree and verify buffer string, faces, and invariants."
  (pcase-let ((`(,conn ,mount ,_get-sent) (effect-ui-dom-test--make-mount)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "col")
             ("createEl" 2 "heading")
             ("createText" 3 "Counter")
             ("insertBefore" 2 3 nil)
             ("createEl" 4 "row")
             ("createText" 5 "Count: ")
             ("createEl" 6 "span")
             ("setProp" 6 "face" "bold")
             ("createText" 7 "0")
             ("insertBefore" 6 7 nil)
             ("insertBefore" 4 5 nil)
             ("insertBefore" 4 6 nil)
             ("insertBefore" 1 2 nil)
             ("insertBefore" 1 4 nil)
             ("insertBefore" 0 1 nil))
           1)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (equal (buffer-string) "Counter\nCount: 0\n"))
            (should (eq (get-text-property 1 'face) 'bold))
            (should (eq (get-text-property 16 'face) 'bold))
            ;; Update count in-place via setText
            (goto-char 16)
            (effect-ui-dom-apply-commit mount '(("setText" 7 "42")) 2)
            (should (effect-ui-dom-check-invariants mount))
            (should (equal (buffer-string) "Counter\nCount: 42\n"))
            (should (= (point) 16))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-dom-adjacent-empty-siblings ()
  "Verify boundary-marker invariant holds with adjacent zero-length siblings."
  (pcase-let ((`(,conn ,mount ,_get-sent) (effect-ui-dom-test--make-mount)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "row")
             ("createText" 2 "")
             ("createText" 3 "")
             ("createText" 4 "")
             ("insertBefore" 1 2 nil)
             ("insertBefore" 1 3 nil)
             ("insertBefore" 1 4 nil)
             ("insertBefore" 0 1 nil))
           1)
          (should (effect-ui-dom-check-invariants mount))
          ;; Populate middle empty sibling, then left, then right
          (effect-ui-dom-apply-commit mount '(("setText" 3 "B")) 2)
          (should (effect-ui-dom-check-invariants mount))
          (effect-ui-dom-apply-commit mount '(("setText" 2 "A")) 3)
          (should (effect-ui-dom-check-invariants mount))
          (effect-ui-dom-apply-commit mount '(("setText" 4 "C")) 4)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (equal (buffer-string) "ABC\n")))
          ;; Clear middle back to empty and repopulate
          (effect-ui-dom-apply-commit mount '(("setText" 3 "")) 5)
          (should (effect-ui-dom-check-invariants mount))
          (effect-ui-dom-apply-commit mount '(("setText" 3 "-mid-")) 6)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (equal (buffer-string) "A-mid-C\n"))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-dom-reorder-container-and-remove-children ()
  "Verify keyed reorder, createContainer parking/reattach, and removeChildren."
  (pcase-let ((`(,conn ,mount ,_get-sent) (effect-ui-dom-test--make-mount)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "col")
             ("createEl" 2 "row") ("createText" 3 "First") ("insertBefore" 2 3 nil)
             ("createEl" 4 "row") ("createText" 5 "Second") ("insertBefore" 4 5 nil)
             ("createEl" 6 "row") ("createText" 7 "Third") ("insertBefore" 6 7 nil)
             ("insertBefore" 1 2 nil)
             ("insertBefore" 1 4 nil)
             ("insertBefore" 1 6 nil)
             ("insertBefore" 0 1 nil))
           1)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (equal (buffer-string) "First\nSecond\nThird\n")))
          ;; Move Third (6) before First (2)
          (effect-ui-dom-apply-commit mount '(("insertBefore" 1 6 2)) 2)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (equal (buffer-string) "Third\nFirst\nSecond\n")))
          ;; Park Second (4) in a detached container, then reattach before First (2)
          (effect-ui-dom-apply-commit
           mount
           '(("createContainer" 90)
             ("insertBefore" 90 4 nil))
           3)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (equal (buffer-string) "Third\nFirst\n")))
          (effect-ui-dom-apply-commit mount '(("insertBefore" 1 4 2)) 4)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (equal (buffer-string) "Third\nSecond\nFirst\n")))
          ;; Bulk clear via removeChildren
          (effect-ui-dom-apply-commit mount '(("removeChildren" 1)) 5)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (equal (buffer-string) ""))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-dom-events-and-ancestor-bubbling ()
  "Verify RET press, keymap chords, and ancestor bubbling emit NDJSON events."
  (pcase-let ((`(,conn ,mount ,get-sent) (effect-ui-dom-test--make-mount)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "row")
             ("setEvents" 1 nil ((r . "key:r")))
             ("createEl" 2 "button")
             ("setEvents" 2 ((press . ((preventDefault . "always")))) nil)
             ("createText" 3 "[+1]")
             ("insertBefore" 2 3 nil)
             ("insertBefore" 1 2 nil)
             ("insertBefore" 0 1 nil))
           1)
          (with-current-buffer (effect-ui-mount-buffer mount)
            (goto-char 2) ; inside "[+1]"
            ;; Press RET hits inner button (node 2)
            (should (effect-ui-dom-trigger-at-point "RET" "keyboard"))
            ;; Key "r" bubbles up from button (node 2) to row (node 1)
            (should (effect-ui-dom-trigger-at-point "r" "keyboard"))
            ;; Unclaimed key returns nil
            (should-not (effect-ui-dom-trigger-at-point "z" "keyboard")))
          (let* ((msgs (mapcar (lambda (l) (effect-ui-protocol-decode (string-trim-right l "\n")))
                               (funcall get-sent))))
            (should (= (length msgs) 2))
            (should (equal (alist-get 'nodeId (nth 0 msgs)) 2))
            (should (equal (alist-get 'event (nth 0 msgs)) "press"))
            (should (equal (alist-get 'nodeId (nth 1 msgs)) 1))
            (should (equal (alist-get 'event (nth 1 msgs)) "key:r"))))
      (effect-ui-dom-unmount conn "m1"))))

(provide 'effect-ui-dom-test)
;;; effect-ui-dom-test.el ends here
