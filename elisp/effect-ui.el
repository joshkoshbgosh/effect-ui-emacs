;;; effect-ui.el --- Emacs-native rendering backend for @effect/ui -*- lexical-binding: t; -*-

;; Copyright (C) 2026
;; Version: 0.1.0
;; Package-Requires: ((emacs "29.1"))
;; Keywords: ui, tools, processes

;;; Commentary:
;; Public entry point for `@effect/ui-emacs'.  Provides `effect-ui-mode'
;; (derived from `special-mode' with clean extension seams for optional modal
;; editing layers) and process/socket connection helpers.

;;; Code:

(require 'effect-ui-protocol)
(require 'effect-ui-layout)
(require 'effect-ui-dom)
(require 'effect-ui-input)
(require 'effect-ui-commands)

(defgroup effect-ui nil
  "Emacs-native rendering backend for Effect UI."
  :group 'applications
  :prefix "effect-ui-")

(defvar-keymap effect-ui-mode-map
  :doc "Base keymap for `effect-ui-mode' buffers."
  :parent special-mode-map
  "TAB" #'effect-ui-next-interactive
  "<tab>" #'effect-ui-next-interactive
  "<backtab>" #'effect-ui-prev-interactive
  "S-TAB" #'effect-ui-prev-interactive)

(defvar-local effect-ui-active-keymap nil
  "Buffer-local keymap holding keys dynamically claimed by mounted components.")

(defvar effect-ui-enter-editable-hook nil
  "Hook run when point enters an inline editable `effect-ui' field.")

(defvar effect-ui-leave-editable-hook nil
  "Hook run when point leaves an inline editable `effect-ui' field.")

(defun effect-ui-editable-at-point-p (&optional pos)
  "Return non-nil if POS (default `point') lies inside an inline editable field."
  (not (null (get-text-property (or pos (point)) 'effect-ui-editable))))

(define-derived-mode effect-ui-mode special-mode "Effect-UI"
  "Major mode for buffers rendered by `@effect/ui-emacs'."
  :group 'effect-ui
  (setq-local buffer-read-only t)
  (setq-local truncate-lines nil)
  (effect-ui-input-setup-buffer))

(defun effect-ui-start-process (name command &optional on-hello-ack)
  "Spawn subprocess COMMAND under NAME over stdio pipes and send `hello'.
Returns an `effect-ui-connection' with DOM and command handlers attached.
ON-HELLO-ACK, if non-nil, is called with (CONN MSG) once the server
acknowledges the handshake."
  (let* ((conn (effect-ui-connection-create :on-hello-ack on-hello-ack))
         (stderr-buf (get-buffer-create (format "*%s-stderr*" name)))
         (proc (make-process
                :name name
                :command command
                :connection-type 'pipe
                :coding 'utf-8-unix
                :stderr stderr-buf
                :noquery t
                :filter (effect-ui-protocol-process-filter conn))))
    (setf (effect-ui-connection-process conn) proc)
    (effect-ui-dom-attach-handlers conn)
    (effect-ui-commands-attach-handlers conn)
    (effect-ui-protocol-send-hello conn)
    conn))

(defun effect-ui-default-socket-path ()
  "Return the default Unix domain socket path for a shared `effect-ui' daemon."
  (expand-file-name
   "effect-ui-emacs.sock"
   (or (getenv "XDG_RUNTIME_DIR") temporary-file-directory)))

(defun effect-ui-connect-socket (name socket-path &optional on-hello-ack)
  "Connect to a shared `@effect/ui-emacs' daemon at Unix SOCKET-PATH.
Returns an `effect-ui-connection' with DOM and command handlers attached and
sends `hello'."
  (let* ((conn (effect-ui-connection-create :on-hello-ack on-hello-ack))
         (proc (make-network-process
                :name name
                :family 'local
                :service socket-path
                :coding 'utf-8-unix
                :noquery t
                :filter (effect-ui-protocol-process-filter conn))))
    (setf (effect-ui-connection-process conn) proc)
    (effect-ui-dom-attach-handlers conn)
    (effect-ui-commands-attach-handlers conn)
    (effect-ui-protocol-send-hello conn)
    conn))

(defun effect-ui-stop (conn)
  "Stop and disconnect an active `effect-ui-connection' CONN."
  (when conn
    (when (fboundp 'effect-ui-dom-unmount)
      (let ((ids nil))
        (maphash (lambda (id _mount) (push id ids))
                 (effect-ui-connection-mounts conn))
        (dolist (id ids)
          (ignore-errors (effect-ui-dom-unmount conn id t)))))
    (let ((proc (effect-ui-connection-process conn)))
      (when (and proc (process-live-p proc))
        (delete-process proc)))))

;;;###autoload
(defun effect-ui-connect-daemon (&optional socket-path)
  "Connect interactively to a running `@effect/ui-emacs' Unix socket daemon."
  (interactive)
  (let ((path (or socket-path (effect-ui-default-socket-path))))
    (unless (file-exists-p path)
      (user-error "effect-ui daemon socket not found at %s" path))
    (effect-ui-connect-socket "effect-ui-daemon" path)))

(provide 'effect-ui)
;;; effect-ui.el ends here
