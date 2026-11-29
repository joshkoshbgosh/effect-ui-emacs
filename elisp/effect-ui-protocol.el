;;; effect-ui-protocol.el --- NDJSON wire protocol for @effect/ui-emacs -*- lexical-binding: t; -*-

;; Copyright (C) 2026
;; Version: 0.1.0
;; Package-Requires: ((emacs "29.1"))
;; Keywords: ui, tools, processes

;;; Commentary:
;; Implements v0.1 NDJSON framing, capability detection, handshake, and
;; multiplexed mount/RPC message dispatch for `@effect/ui-emacs'.
;;
;; Targets Emacs 29.1+ as the public compatibility floor (native C JSON,
;; treesit, keymap-set, pixel-scroll-precision, GUI child-frames) while
;; advertising newer Emacs 30/31/32+ capabilities progressively in `hello'.

;;; Code:

(require 'cl-lib)
(require 'json)

(defconst effect-ui-protocol-version "0.1"
  "Wire protocol version implemented by `effect-ui-protocol'.")

(cl-defstruct (effect-ui-connection
               (:constructor effect-ui-connection-create)
               (:copier nil))
  "A multiplexed NDJSON connection to an `@effect/ui-emacs' runtime."
  process          ; Emacs process object (pipe or local socket), or nil in tests
  send-fn          ; Function (LINE) -> nil; overrides `process-send-string' when set
  (buffer "")      ; Partial NDJSON line accumulator
  (mounts (make-hash-table :test 'equal)) ; mountId -> mount state
  (active-cmds (make-hash-table :test 'equal)) ; reqId -> cancel-fn
  (hello-acked-p nil)
  (server-name nil)
  (handlers (make-hash-table :test 'equal)) ; op string -> (lambda (conn msg))
  (on-hello-ack nil))

(defun effect-ui-protocol--bool (value)
  "Convert Elisp truthy/nil VALUE into a JSON boolean for `json-serialize'."
  (if value t :false))

(defun effect-ui-protocol-capabilities ()
  "Return an alist describing this Emacs instance's UI capabilities."
  (let* ((gui (display-graphic-p))
         (child-frame (and gui (fboundp 'make-frame)))
         (tty-child-frame (and (not gui)
                               (or (featurep 'tty-child-frames)
                                   (>= emacs-major-version 31))))
         (svg (and (fboundp 'image-type-available-p)
                   (image-type-available-p 'svg)))
         (treesit (and (fboundp 'treesit-available-p)
                       (treesit-available-p)))
         (pixel-scroll (fboundp 'pixel-scroll-precision-mode)))
    `((gui . ,(effect-ui-protocol--bool gui))
      (childFrame . ,(effect-ui-protocol--bool child-frame))
      (ttyChildFrame . ,(effect-ui-protocol--bool tty-child-frame))
      (svg . ,(effect-ui-protocol--bool svg))
      (treesit . ,(effect-ui-protocol--bool treesit))
      (pixelScroll . ,(effect-ui-protocol--bool pixel-scroll)))))

(defun effect-ui-protocol-encode (obj)
  "Serialize Elisp OBJ as a single NDJSON line ending with newline."
  (concat (json-serialize obj :null-object :null :false-object :false) "\n"))

(defun effect-ui-protocol-decode (line)
  "Parse a single NDJSON LINE into an Elisp alist structure."
  (json-parse-string line
                     :object-type 'alist
                     :array-type 'list
                     :null-object nil
                     :false-object :false))

(defun effect-ui-protocol-send (conn obj)
  "Send Elisp OBJ over CONN as an NDJSON frame."
  (let ((line (effect-ui-protocol-encode obj))
        (send-fn (effect-ui-connection-send-fn conn))
        (proc (effect-ui-connection-process conn)))
    (cond
     (send-fn (funcall send-fn line))
     ((and proc (process-live-p proc))
      (process-send-string proc line))
     (t (error "effect-ui-protocol: connection has no live transport")))))

(defun effect-ui-protocol-send-hello (conn)
  "Send the initial `hello' handshake message over CONN."
  (effect-ui-protocol-send
   conn
   `((op . "hello")
     (protocol . ,effect-ui-protocol-version)
     (emacsVersion . ,emacs-version)
     (caps . ,(effect-ui-protocol-capabilities)))))

(defun effect-ui-protocol-send-cmd-result (conn req-id value)
  "Send a `cmdResult' response for REQ-ID with VALUE over CONN."
  (effect-ui-protocol-send
   conn
   `((op . "cmdResult")
     (reqId . ,req-id)
     (value . ,(if (null value) :null value)))))

(defun effect-ui-protocol-send-cmd-cancel (conn req-id reason)
  "Send a `cmdCancel' response for REQ-ID with REASON over CONN."
  (effect-ui-protocol-send
   conn
   `((op . "cmdCancel")
     (reqId . ,req-id)
     (reason . ,reason))))

(defun effect-ui-protocol-send-cmd-error (conn req-id code message)
  "Send a `cmdError' response for REQ-ID with CODE and MESSAGE over CONN."
  (effect-ui-protocol-send
   conn
   `((op . "cmdError")
     (reqId . ,req-id)
     (code . ,code)
     (message . ,message))))

(defun effect-ui-protocol-register-handler (conn op fn)
  "Register FN (called with CONN and MSG) to handle incoming OP messages."
  (puthash op fn (effect-ui-connection-handlers conn)))

(defun effect-ui-protocol--dispatch (conn msg)
  "Dispatch decoded incoming MSG on CONN."
  (let* ((op (alist-get 'op msg))
         (handler (gethash op (effect-ui-connection-handlers conn))))
    (cond
     ((equal op "helloAck")
      (let ((proto (alist-get 'protocol msg))
            (server (alist-get 'server msg)))
        (unless (equal proto effect-ui-protocol-version)
          (error "effect-ui-protocol: version mismatch (server=%s, emacs=%s)"
                 proto effect-ui-protocol-version))
        (setf (effect-ui-connection-hello-acked-p conn) t)
        (setf (effect-ui-connection-server-name conn) server)
        (when-let* ((cb (effect-ui-connection-on-hello-ack conn)))
          (funcall cb conn msg))
        (when handler
          (funcall handler conn msg))))
     (handler
      (funcall handler conn msg))
     (t
      ;; Unhandled ops are ignored in Phase 0 until DOM/command handlers attach.
      nil))))

(defun effect-ui-protocol-feed (conn chunk)
  "Feed raw string CHUNK into CONN, decoding and dispatching complete NDJSON lines."
  (let ((buf (concat (effect-ui-connection-buffer conn) chunk))
        (start 0)
        (lines nil)
        nl)
    (while (setq nl (string-search "\n" buf start))
      (let ((line (string-trim-right (substring buf start nl) "\r")))
        (setq start (1+ nl))
        (when (> (length line) 0)
          (push line lines))))
    ;; Update buffer BEFORE dispatching so any re-entrant process I/O cannot
    ;; corrupt or replay partial lines.
    (setf (effect-ui-connection-buffer conn) (substring buf start))
    (dolist (line (nreverse lines))
      (effect-ui-protocol--dispatch conn (effect-ui-protocol-decode line)))))

(defun effect-ui-protocol-process-filter (conn)
  "Return a process filter function bound to CONN."
  (lambda (_proc chunk)
    (effect-ui-protocol-feed conn chunk)))

(provide 'effect-ui-protocol)
;;; effect-ui-protocol.el ends here
