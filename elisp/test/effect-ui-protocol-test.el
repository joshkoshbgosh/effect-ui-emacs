;;; effect-ui-protocol-test.el --- ERT tests for effect-ui-protocol -*- lexical-binding: t; -*-

;;; Code:

(require 'ert)
(require 'effect-ui)

(ert-deftest effect-ui-protocol-hello-handshake ()
  "Verify `hello' emission, chunked NDJSON framing, and `helloAck' handling."
  (let* ((sent '())
         (acked nil)
         (conn (effect-ui-connection-create
                :send-fn (lambda (line) (push line sent))
                :on-hello-ack (lambda (_c msg) (setq acked msg)))))
    (effect-ui-protocol-send-hello conn)
    (should (= (length sent) 1))
    (let ((hello (effect-ui-protocol-decode (string-trim-right (car sent) "\n"))))
      (should (equal (alist-get 'op hello) "hello"))
      (should (equal (alist-get 'protocol hello) effect-ui-protocol-version))
      (should (equal (alist-get 'emacsVersion hello) emacs-version))
      (should (alist-get 'caps hello)))
    ;; Feed helloAck split across two arbitrary chunks
    (let ((ack-line (effect-ui-protocol-encode
                     `((op . "helloAck")
                       (protocol . ,effect-ui-protocol-version)
                       (server . "@effect/ui-emacs")))))
      (effect-ui-protocol-feed conn (substring ack-line 0 12))
      (should-not (effect-ui-connection-hello-acked-p conn))
      (effect-ui-protocol-feed conn (substring ack-line 12))
      (should (effect-ui-connection-hello-acked-p conn))
      (should (equal (effect-ui-connection-server-name conn) "@effect/ui-emacs"))
      (should acked))))

(ert-deftest effect-ui-protocol-dispatch-registered-handler ()
  "Verify incoming `cmd' messages dispatch to registered handlers."
  (let* ((sent '())
         (conn (effect-ui-connection-create
                :send-fn (lambda (line) (push line sent)))))
    (effect-ui-protocol-register-handler
     conn "cmd"
     (lambda (c msg)
       (when (equal (alist-get 'method msg) "ping")
         (effect-ui-protocol-send-cmd-result c (alist-get 'reqId msg) "pong"))))
    (effect-ui-protocol-feed
     conn
     (effect-ui-protocol-encode
      '((op . "cmd") (reqId . "r1") (mountId . "m1") (method . "ping") (args . ()))))
    (should (= (length sent) 1))
    (let ((res (effect-ui-protocol-decode (string-trim-right (car sent) "\n"))))
      (should (equal (alist-get 'op res) "cmdResult"))
      (should (equal (alist-get 'reqId res) "r1"))
      (should (equal (alist-get 'value res) "pong")))))

(provide 'effect-ui-protocol-test)
;;; effect-ui-protocol-test.el ends here
