;;; effect-ui-input-test.el --- ERT tests for effect-ui-input -*- lexical-binding: t; -*-

;;; Code:

(require 'ert)
(require 'effect-ui)

(defun effect-ui-input-test--make-mount ()
  (let* ((sent '())
         (conn (effect-ui-connection-create
                :send-fn (lambda (line) (push line sent))))
         (_ (effect-ui-dom-attach-handlers conn))
         (mount (effect-ui-dom-create-mount
                 conn "m1" '((kind . "buffer") (name . "*effect-ui-input-test*")))))
    (list conn mount (lambda () (nreverse (copy-sequence sent))))))

(ert-deftest effect-ui-input-inline-field-edit-and-guards ()
  "Verify inline `input' edits emit `input' events while surrounding text & sentinel stay protected."
  (pcase-let ((`(,conn ,mount ,get-sent) (effect-ui-input-test--make-mount)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "row")
             ("createText" 2 "Search: ")
             ("createEl" 3 "input")
             ("setProp" 3 "value" "")
             ("setProp" 3 "placeholder" "type here...")
             ("setEvents" 3 ((input . nil) (submit . nil)) nil)
             ("insertBefore" 1 2 nil)
             ("insertBefore" 1 3 nil)
             ("insertBefore" 0 1 nil))
           1)
          (should (effect-ui-dom-check-invariants mount))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should-not buffer-read-only)
            (let ((inp (effect-ui-dom--node mount 3)))
              (should (equal (effect-ui-input-field-value inp) ""))
              (should (overlayp (effect-ui-node-placeholder-overlay inp)))
              ;; Editing outside field (inside "Search: ") must fail with buffer-read-only
              (goto-char 2)
              (should-error (insert "X") :type 'buffer-read-only)
              ;; Typing at field start inserts cleanly before sentinel
              (goto-char (marker-position (effect-ui-node-start inp)))
              (insert "hi")
              (should (effect-ui-dom-check-invariants mount))
              (should (equal (effect-ui-input-field-value inp) "hi"))
              (should-not (effect-ui-node-placeholder-overlay inp))
              ;; Deleting sentinel char at end of value must be blocked
              (goto-char (+ (marker-position (effect-ui-node-start inp)) 2))
              (should-error (delete-char 1) :type 'buffer-read-only)
              ;; Submit emits `submit' event with current value
              (should (effect-ui-input-submit-at-point))
              ;; Controlled value update replaces field in place
              (effect-ui-dom-apply-commit mount '(("setProp" 3 "value" "HI")) 2)
              (should (effect-ui-dom-check-invariants mount))
              (should (equal (effect-ui-input-field-value inp) "HI"))))
          (let ((msgs (mapcar (lambda (l) (effect-ui-protocol-decode (string-trim-right l "\n")))
                              (funcall get-sent))))
            (should (cl-some (lambda (m)
                               (and (equal (alist-get 'event m) "input")
                                    (equal (alist-get 'value (alist-get 'payload m)) "hi")))
                             msgs))
            (should (cl-some (lambda (m)
                               (and (equal (alist-get 'event m) "submit")
                                    (equal (alist-get 'value (alist-get 'payload m)) "hi")))
                             msgs))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-input-point-focus-and-editable-hooks ()
  "Verify pointEnter/pointLeave, focus/blur, and modal extension hooks fire cleanly."
  (pcase-let ((`(,conn ,mount ,get-sent) (effect-ui-input-test--make-mount)))
    (let ((entered-count 0)
          (left-count 0))
      (let ((effect-ui-enter-editable-hook (list (lambda () (cl-incf entered-count))))
            (effect-ui-leave-editable-hook (list (lambda () (cl-incf left-count)))))
        (unwind-protect
            (progn
              (effect-ui-dom-apply-commit
               mount
               '(("createEl" 1 "col")
                 ("createEl" 2 "row")
                 ("setEvents" 2 ((pointEnter . nil) (pointLeave . nil)) nil)
                 ("createText" 3 "Item A")
                 ("insertBefore" 2 3 nil)
                 ("createEl" 4 "row")
                 ("createEl" 5 "input")
                 ("setProp" 5 "value" "abc")
                 ("setEvents" 5 ((focus . nil) (blur . nil)) nil)
                 ("insertBefore" 4 5 nil)
                 ("insertBefore" 1 2 nil)
                 ("insertBefore" 1 4 nil)
                 ("insertBefore" 0 1 nil))
               1)
              (with-current-buffer (effect-ui-mount-buffer mount)
                ;; Move point onto Item A
                (goto-char (marker-position (effect-ui-node-start (effect-ui-dom--node mount 3))))
                (effect-ui-input-check-point)
                (should (= entered-count 0))
                ;; Move point into input field
                (goto-char (marker-position (effect-ui-node-start (effect-ui-dom--node mount 5))))
                (effect-ui-input-check-point)
                (should (= entered-count 1))
                (should (= left-count 0))
                (should (effect-ui-editable-at-point-p))
                ;; Move back onto Item A -> leaves editable field
                (goto-char (marker-position (effect-ui-node-start (effect-ui-dom--node mount 3))))
                (effect-ui-input-check-point)
                (should (= left-count 1))
                (should-not (effect-ui-editable-at-point-p)))
              (let ((events (mapcar (lambda (l)
                                      (alist-get 'event (effect-ui-protocol-decode (string-trim-right l "\n"))))
                                    (funcall get-sent))))
                (should (equal events '("pointEnter" "pointLeave" "focus" "blur" "pointEnter")))))
          (effect-ui-dom-unmount conn "m1"))))))

(ert-deftest effect-ui-input-backspace-and-special-keys-inside-field ()
  "Verify DEL/backspace, C-d, SPC, `q', `g', and RET work inside `h.input' despite `special-mode'."
  (pcase-let ((`(,conn ,mount ,get-sent) (effect-ui-input-test--make-mount)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "row")
             ("createText" 2 "Task: ")
             ("createEl" 3 "input")
             ("setProp" 3 "value" "q g")
             ("setEvents" 3 ((input . nil) (submit . nil)) nil)
             ("insertBefore" 1 2 nil)
             ("insertBefore" 1 3 nil)
             ("insertBefore" 0 1 nil))
           1)
          (with-current-buffer (effect-ui-mount-buffer mount)
            (let* ((inp (effect-ui-dom--node mount 3))
                   (s (marker-position (effect-ui-node-start inp))))
              ;; Move to end of value (on the sentinel char)
              (goto-char (+ s 3))
              ;; DEL must bind to our backward-delete command, NOT `scroll-down-command'
              (should (eq (key-binding (kbd "DEL")) #'effect-ui-input-backward-delete-char))
              (should (eq (key-binding (kbd "q")) #'self-insert-command))
              (should (eq (key-binding (kbd "SPC")) #'self-insert-command))
              ;; Backspace removes 'g', leaving "q "
              (call-interactively (key-binding (kbd "DEL")))
              (should (equal (effect-ui-input-field-value inp) "q "))
              ;; Backspace twice more empties the field and restores placeholder safely
              (call-interactively (key-binding (kbd "DEL")))
              (call-interactively (key-binding (kbd "DEL")))
              (should (equal (effect-ui-input-field-value inp) ""))
              ;; Extra Backspace at start of empty field is a safe no-op (no read-only error)
              (call-interactively (key-binding (kbd "DEL")))
              (should (equal (effect-ui-input-field-value inp) ""))
              ;; Insert 'q' then delete forward with C-d from start
              (insert "qg")
              (goto-char s)
              (call-interactively (key-binding (kbd "C-d")))
              (should (equal (effect-ui-input-field-value inp) "g"))
              ;; RET submits the input field
              (call-interactively (key-binding (kbd "RET")))))
          (let ((msgs (mapcar (lambda (l) (effect-ui-protocol-decode (string-trim-right l "\n")))
                              (funcall get-sent))))
            (should (cl-some (lambda (m)
                               (and (equal (alist-get 'event m) "submit")
                                    (equal (alist-get 'value (alist-get 'payload m)) "g")))
                             msgs))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-dom-remount-existing-buffer-no-read-only-error ()
  "Verify remounting onto an existing `effect-ui-mode' buffer does not signal `buffer-read-only'."
  (let* ((buf-name "*effect-ui-remount-test*")
         (conn1 (effect-ui-connection-create :send-fn (lambda (_line) nil)))
         (conn2 (effect-ui-connection-create :send-fn (lambda (_line) nil)))
         (m1 (effect-ui-dom-create-mount conn1 "m1" `((type . "buffer") (name . ,buf-name)))))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           m1
           '(("createEl" 1 "input")
             ("setProp" 1 "placeholder" "Old leaked placeholder...")
             ("setProp" 1 "value" "")
             ("insertBefore" 0 1 nil))
           1)
          ;; Remount directly into the same existing buffer without unmounting m1 first.
          (let ((m2 (effect-ui-dom-create-mount conn2 "m2" `((type . "buffer") (name . ,buf-name)))))
            (effect-ui-dom-apply-commit
             m2
             '(("createEl" 1 "text")
               ("createText" 2 "Fresh mounted content")
               ("insertBefore" 1 2 nil)
               ("insertBefore" 0 1 nil))
             1)
            (with-current-buffer (effect-ui-mount-buffer m2)
              (should (string-match-p "Fresh mounted content" (buffer-string)))
              (should-not (string-match-p "Old leaked" (buffer-string)))
              ;; Previous mount's placeholder overlay must be removed on remount.
              (should (null (overlays-in (point-min) (point-max))))
              (should (eq effect-ui-dom--mount m2)))))
      (ignore-errors (effect-ui-dom-unmount conn1 "m1"))
      (ignore-errors (effect-ui-dom-unmount conn2 "m2"))
      (when (get-buffer buf-name)
        (kill-buffer buf-name)))))

(ert-deftest effect-ui-input-placeholder-legible-contrast ()
  "Verify inline input placeholders inherit field styling and meet WCAG AA contrast."
  ;; Adaptive blend on dark (doom-gruvbox) and light (default widget-field) palettes
  (dolist (pair '(("#ebdbb2" . "#3c3836")
                  ("#bbc2cf" . "#21242b")
                  ("#000000" . "#d9d9d9")))
    (let* ((fg-rgb (effect-ui-input--parse-color (car pair)))
           (bg-rgb (effect-ui-input--parse-color (cdr pair)))
           (blended (effect-ui-input--blend-placeholder-fg fg-rgb bg-rgb))
           (blended-rgb (effect-ui-input--parse-color blended)))
      (should (string-match-p "^#[0-9a-fA-F]\\{6\\}$" blended))
      (should (>= (effect-ui-input--contrast-ratio blended-rgb bg-rgb) 4.5))))
  ;; Placeholder overlay inherits `widget-field' instead of low-contrast bare `shadow'
  (pcase-let ((`(,conn ,mount ,_get-sent) (effect-ui-input-test--make-mount)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "input")
             ("setProp" 1 "value" "")
             ("setProp" 1 "placeholder" "type anything...")
             ("insertBefore" 0 1 nil))
           1)
          (with-current-buffer (effect-ui-mount-buffer mount)
            (let* ((inp (effect-ui-dom--node mount 1))
                   (ov (effect-ui-node-placeholder-overlay inp))
                   (bs (and ov (overlay-get ov 'before-string)))
                   (face (and bs (get-text-property 0 'face bs))))
              (should (stringp bs))
              (should (equal bs "type anything..."))
              (should (listp face))
              (should-not (eq face 'shadow))
              (should (memq 'widget-field face)))))
      (effect-ui-dom-unmount conn "m1"))))

(provide 'effect-ui-input-test)
;;; effect-ui-input-test.el ends here
