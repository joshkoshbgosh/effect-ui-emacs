;;; effect-ui-commands-test.el --- ERT tests for effect-ui-commands -*- lexical-binding: t; -*-

;;; Code:

(require 'ert)
(require 'cl-lib)
(require 'effect-ui)

(defun effect-ui-commands-test--make-env ()
  (let* ((sent '())
         (conn (effect-ui-connection-create
                :send-fn (lambda (line) (push line sent))))
         (_ (effect-ui-dom-attach-handlers conn))
         (_ (effect-ui-commands-attach-handlers conn))
         (mount (effect-ui-dom-create-mount
                 conn "m1" '((kind . "buffer") (name . "*effect-ui-cmd-test*")))))
    (list conn mount (lambda ()
                       (mapcar (lambda (l)
                                 (effect-ui-protocol-decode (string-trim-right l "\n")))
                               (nreverse (copy-sequence sent)))))))

(ert-deftest effect-ui-commands-goto-and-measure ()
  "Verify `gotoNode' moves point and `measure' returns accurate line/col/span."
  (pcase-let ((`(,conn ,mount ,get-msgs) (effect-ui-commands-test--make-env)))
    (unwind-protect
        (progn
          (effect-ui-dom-apply-commit
           mount
           '(("createEl" 1 "col")
             ("createEl" 2 "row") ("createText" 3 "Line 1") ("insertBefore" 2 3 nil)
             ("createEl" 4 "row") ("createText" 5 "Line 2") ("insertBefore" 4 5 nil)
             ("insertBefore" 1 2 nil)
             ("insertBefore" 1 4 nil)
             ("insertBefore" 0 1 nil))
           1)
          (effect-ui-protocol-feed
           conn
           (effect-ui-protocol-encode
            '((op . "cmd") (reqId . "r1") (mountId . "m1") (method . "gotoNode") (args . ((nodeId . 4))))))
          (effect-ui-protocol-feed
           conn
           (effect-ui-protocol-encode
            '((op . "cmd") (reqId . "r2") (mountId . "m1") (method . "measure") (args . ((nodeId . 4))))))
          (with-current-buffer (effect-ui-mount-buffer mount)
            (should (= (line-number-at-pos (point)) 2)))
          (let ((msgs (funcall get-msgs)))
            (should (= (length msgs) 2))
            (should (equal (alist-get 'op (nth 0 msgs)) "cmdResult"))
            (let ((rect (alist-get 'value (nth 1 msgs))))
              (should (= (alist-get 'line rect) 2))
              (should (= (alist-get 'column rect) 0)))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-commands-edit-buffer-commit-and-cancel ()
  "Verify `editBuffer' commits text on C-c C-c and closes on remote `cmdCancel'."
  (pcase-let ((`(,conn ,_mount ,get-msgs) (effect-ui-commands-test--make-env)))
    (unwind-protect
        (progn
          ;; 1. Commit flow
          (let ((buf (effect-ui-commands--open-edit-buffer
                      conn "r-edit-1"
                      '((content . "Initial") (mode . "text-mode") (title . "Note")))))
            (should (buffer-live-p buf))
            (with-current-buffer buf
              (goto-char (point-max))
              (insert " updated")
              (effect-ui-edit-commit))
            (should-not (buffer-live-p buf)))
          ;; 2. Remote cmdCancel closes edit buffer without sending another cancel
          (let ((buf2 (effect-ui-commands--open-edit-buffer
                       conn "r-edit-2"
                       '((content . "Draft") (title . "CancelMe")))))
            (should (buffer-live-p buf2))
            (effect-ui-protocol-feed
             conn
             (effect-ui-protocol-encode '((op . "cmdCancel") (reqId . "r-edit-2"))))
            (should-not (buffer-live-p buf2)))
          (let ((msgs (funcall get-msgs)))
            (should (= (length msgs) 1))
            (should (equal (alist-get 'op (car msgs)) "cmdResult"))
            (should (equal (alist-get 'reqId (car msgs)) "r-edit-1"))
            (should (equal (alist-get 'value (car msgs)) "Initial updated"))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-commands-completing-read-and-quit ()
  "Verify `completingRead' returns selection and maps C-g (`quit') to `cmdCancel'."
  (pcase-let ((`(,conn ,_mount ,get-msgs) (effect-ui-commands-test--make-env)))
    (unwind-protect
        (progn
          ;; 1. Successful selection
          (cl-letf (((symbol-function 'completing-read)
                     (lambda (&rest _) "Today")))
            (effect-ui-protocol-feed
             conn
             (effect-ui-protocol-encode
              '((op . "cmd") (reqId . "r-pick") (mountId . "m1")
                (method . "completingRead")
                (args . ((prompt . "Bucket: ") (candidates . ["Today" "Next"]))))))
            (sleep-for 0.05))
          ;; 2. C-g quit -> cmdCancel
          (cl-letf (((symbol-function 'completing-read)
                     (lambda (&rest _) (signal 'quit nil))))
            (effect-ui-protocol-feed
             conn
             (effect-ui-protocol-encode
              '((op . "cmd") (reqId . "r-quit") (mountId . "m1")
                (method . "completingRead")
                (args . ((prompt . "Bucket: ") (candidates . ["Today" "Next"]))))))
            (sleep-for 0.05))
          (let ((msgs (funcall get-msgs)))
            (should (= (length msgs) 2))
            (should (equal (alist-get 'op (nth 0 msgs)) "cmdResult"))
            (should (equal (alist-get 'value (nth 0 msgs)) "Today"))
            (should (equal (alist-get 'op (nth 1 msgs)) "cmdCancel"))
            (should (equal (alist-get 'reason (nth 1 msgs)) "quit"))))
      (effect-ui-dom-unmount conn "m1"))))

(ert-deftest effect-ui-commands-custom-registry-and-unknown-rejection ()
  "Verify capability-scoped custom RPC registration, unregister, and unknown method rejection."
  (pcase-let ((`(,conn ,_mount ,get-msgs) (effect-ui-commands-test--make-env)))
    (unwind-protect
        (progn
          (effect-ui-commands-register
           "custom.echo"
           (lambda (c req-id _mount-id args)
             (effect-ui-protocol-send-cmd-result c req-id (alist-get 'text args))))
          (effect-ui-protocol-feed
           conn
           (effect-ui-protocol-encode
            '((op . "cmd") (reqId . "c1") (mountId . "m1")
              (method . "custom.echo") (args . ((text . "hello"))))))
          ;; Unregistered / arbitrary eval must always return UNKNOWN_METHOD
          (effect-ui-protocol-feed
           conn
           (effect-ui-protocol-encode
            '((op . "cmd") (reqId . "c2") (mountId . "m1")
              (method . "eval") (args . ((form . "(+ 1 2)"))))))
          (effect-ui-commands-unregister "custom.echo")
          (effect-ui-protocol-feed
           conn
           (effect-ui-protocol-encode
            '((op . "cmd") (reqId . "c3") (mountId . "m1")
              (method . "custom.echo") (args . ((text . "gone"))))))
          (let ((msgs (funcall get-msgs)))
            (should (= (length msgs) 3))
            (should (equal (alist-get 'op (nth 0 msgs)) "cmdResult"))
            (should (equal (alist-get 'value (nth 0 msgs)) "hello"))
            (should (equal (alist-get 'op (nth 1 msgs)) "cmdError"))
            (should (equal (alist-get 'code (nth 1 msgs)) "UNKNOWN_METHOD"))
            (should (equal (alist-get 'op (nth 2 msgs)) "cmdError"))
            (should (equal (alist-get 'code (nth 2 msgs)) "UNKNOWN_METHOD"))))
      (effect-ui-commands-unregister "custom.echo")
      (effect-ui-dom-unmount conn "m1"))))

(provide 'effect-ui-commands-test)
;;; effect-ui-commands-test.el ends here
