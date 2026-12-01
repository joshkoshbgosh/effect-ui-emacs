;;; effect-ui-layout-test.el --- ERT tests for effect-ui-layout & global subs -*- lexical-binding: t; -*-

;;; Code:

(require 'ert)
(require 'cl-lib)
(require 'effect-ui)

(defun effect-ui-layout-test--make-env ()
  (let* ((sent '())
         (conn (effect-ui-connection-create
                :send-fn (lambda (line) (push line sent))))
         (_ (effect-ui-dom-attach-handlers conn))
         (mount (effect-ui-dom-create-mount
                 conn "m1" '((kind . "buffer") (name . "*effect-ui-layout-test*")))))
    (list conn mount (lambda ()
                       (mapcar (lambda (l)
                                 (effect-ui-protocol-decode (string-trim-right l "\n")))
                               (nreverse (copy-sequence sent)))))))

(ert-deftest effect-ui-layout-chrome-header-mode-tab ()
  "Verify headerLine/modeLine/tabLine render into buffer chrome, not body text."
  (pcase-let ((`(,conn ,mount ,_get-msgs) (effect-ui-layout-test--make-env)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "col")
             ("createEl" 2 "headerLine")
             ("createEl" 3 "b")
             ("createText" 4 "Tasks")
             ("insertBefore" 3 4 nil)
             ("createEl" 5 "spacer")
             ("setProp" 5 "align" "right")
             ("createText" 6 "3 open")
             ("insertBefore" 2 3 nil)
             ("insertBefore" 2 5 nil)
             ("insertBefore" 2 6 nil)
             ("createEl" 7 "modeLine")
             ("createText" 8 " Effect-UI Mode ")
             ("insertBefore" 7 8 nil)
             ("createEl" 9 "row")
             ("createText" 10 "Body line")
             ("insertBefore" 9 10 nil)
             ("insertBefore" 1 2 nil)
             ("insertBefore" 1 7 nil)
             ("insertBefore" 1 9 nil)
             ("insertBefore" 0 1 nil))
           1)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (equal (buffer-string) "Body line\n"))
            (should (stringp header-line-format))
            (should (equal (substring-no-properties header-line-format) "Tasks 3 open"))
            (should (eq (get-text-property 0 'face header-line-format) 'bold))
            (should (equal (get-text-property 5 'display header-line-format)
                           '(space :align-to (- right 6))))
            (should (equal (substring-no-properties mode-line-format) " Effect-UI Mode "))
            ;; Updating text inside headerLine refreshes header-line-format live
            (effect-ui-dom-apply-commit mount '(("setText" 6 "2 open")) 2)
            (should (equal (substring-no-properties header-line-format) "Tasks 2 open"))
            ;; Removing headerLine clears buffer-local header-line-format
            (effect-ui-dom-apply-commit mount '(("remove" 2)) 3)
            (should-not (local-variable-p 'header-line-format))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-layout-code-font-lock-and-spacers ()
  "Verify `code' and `diff' harvest real Emacs faces and `spacer' sets display specs."
  (pcase-let ((`(,conn ,mount ,_get-msgs) (effect-ui-layout-test--make-env)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "col")
             ("createEl" 2 "code")
             ("setProp" 2 "language" "elisp")
             ("setProp" 2 "content" "(defun hello (x) (+ x 1))")
             ("createEl" 3 "row")
             ("createText" 4 "Left")
             ("createEl" 5 "spacer")
             ("setProp" 5 "align" 24)
             ("createText" 6 "Right")
             ("insertBefore" 3 4 nil)
             ("insertBefore" 3 5 nil)
             ("insertBefore" 3 6 nil)
             ("insertBefore" 1 2 nil)
             ("insertBefore" 1 3 nil)
             ("insertBefore" 0 1 nil))
           1)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (string-prefix-p "(defun hello (x) (+ x 1))\nLeft Right\n" (buffer-string)))
            ;; "defun" starts at buffer pos 2 -> font-lock-keyword-face
            (should (eq (get-text-property 2 'face) 'font-lock-keyword-face))
            ;; "hello" starts at buffer pos 8 -> font-lock-function-name-face
            (should (eq (get-text-property 8 'face) 'font-lock-function-name-face))
            ;; Spacer sits between "Left" and "Right" with (space :align-to 24)
            (goto-char (point-min))
            (search-forward "Left")
            (should (equal (get-text-property (point) 'display) '(space :align-to 24)))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-layout-global-subscriptions ()
  "Verify `sub' registers global shortcut chords and bufferKill emits `globalEvent'."
  (pcase-let ((`(,conn ,mount ,get-msgs) (effect-ui-layout-test--make-env)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "row") ("createText" 2 "Dashboard") ("insertBefore" 1 2 nil)
             ("insertBefore" 0 1 nil))
           1)
          (effect-ui-protocol-feed
           conn
           (effect-ui-protocol-encode
            '((op . "sub") (mountId . "m1") (event . "key") (active . t)
              (spec . ((chords . ["g" "C-c r"]))))))
          (effect-ui-protocol-feed
           conn
           (effect-ui-protocol-encode
            '((op . "sub") (mountId . "m1") (event . "bufferKill") (active . t))))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (goto-char (point-min))
            (should (effect-ui-dom-trigger-at-point "g" "keyboard"))
            (should-not (effect-ui-dom-trigger-at-point "z" "keyboard")))
          ;; Killing the buffer fires bufferKill globalEvent
          (kill-buffer (effect-ui-mount-buffer mount))
          (let ((msgs (funcall get-msgs)))
            (should (= (length msgs) 2))
            (should (equal (alist-get 'op (nth 0 msgs)) "globalEvent"))
            (should (equal (alist-get 'event (nth 0 msgs)) "key"))
            (should (equal (alist-get 'key (alist-get 'payload (nth 0 msgs))) "g"))
            (should (equal (alist-get 'op (nth 1 msgs)) "globalEvent"))
            (should (equal (alist-get 'event (nth 1 msgs)) "bufferKill"))))
      (effect-ui-dom-unmount conn "m1"))))

(provide 'effect-ui-layout-test)
;;; effect-ui-layout-test.el ends here
