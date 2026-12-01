;;; effect-ui-commands.el --- RPC command handlers for @effect/ui-emacs -*- lexical-binding: t; -*-

;; Copyright (C) 2026
;; Version: 0.1.0
;; Package-Requires: ((emacs "29.1"))
;; Keywords: ui, tools

;;; Commentary:
;; Handles `cmd' and `cmdCancel' RPC requests from `@effect/ui-emacs':
;; - Ref navigation & measurement: `gotoNode', `focus', `measure'
;; - Native minibuffer & completion prompts: `readString', `completingRead',
;;   `completingReadMultiple', `yOrNP', `readFileName'
;; - Dedicated major-mode edit buffer: `editBuffer' (`C-c C-c' commit, `C-c C-k' cancel)
;; - Echo area & session: `message', `quit'
;;
;; Interactive prompts schedule via `run-at-time 0' so the process filter
;; returns immediately and incoming `cmdCancel' frames can still be processed
;; while a minibuffer or edit buffer is open.

;;; Code:

(require 'cl-lib)
(require 'crm)
(require 'effect-ui-protocol)
(require 'effect-ui-dom)

(defvar-local effect-ui-edit--conn nil)
(defvar-local effect-ui-edit--req-id nil)
(defvar-local effect-ui-edit--settled nil)

(defvar-keymap effect-ui-edit-buffer-mode-map
  :doc "Keymap for dedicated `effect-ui' edit buffers."
  "C-c C-c" #'effect-ui-edit-commit
  "C-c C-k" #'effect-ui-edit-cancel)

(define-minor-mode effect-ui-edit-buffer-mode
  "Minor mode active in dedicated `effect-ui' major-mode edit buffers."
  :lighter " Effect-UI-Edit"
  :keymap effect-ui-edit-buffer-mode-map
  (when effect-ui-edit-buffer-mode
    (setq-local header-line-format
                "Effect-UI Edit: C-c C-c to commit, C-c C-k to cancel")
    (add-hook 'kill-buffer-hook #'effect-ui-edit--on-kill nil t)))

(defun effect-ui-edit--cleanup-cmd (conn req-id)
  "Remove REQ-ID from CONN's active-cmds table."
  (when (and conn req-id)
    (remhash req-id (effect-ui-connection-active-cmds conn))))

(defun effect-ui-edit-commit ()
  "Commit the edited buffer contents back to `@effect/ui-emacs'."
  (interactive)
  (when (and effect-ui-edit--conn effect-ui-edit--req-id (not effect-ui-edit--settled))
    (let ((conn effect-ui-edit--conn)
          (req-id effect-ui-edit--req-id)
          (text (buffer-string)))
      (setq effect-ui-edit--settled t)
      (effect-ui-edit--cleanup-cmd conn req-id)
      (effect-ui-protocol-send-cmd-result conn req-id text)
      (kill-buffer (current-buffer)))))

(defun effect-ui-edit-cancel ()
  "Cancel editing and notify `@effect/ui-emacs' with `cmdCancel'."
  (interactive)
  (when (and effect-ui-edit--conn effect-ui-edit--req-id (not effect-ui-edit--settled))
    (let ((conn effect-ui-edit--conn)
          (req-id effect-ui-edit--req-id))
      (setq effect-ui-edit--settled t)
      (effect-ui-edit--cleanup-cmd conn req-id)
      (effect-ui-protocol-send-cmd-cancel conn req-id "cancel")
      (kill-buffer (current-buffer)))))

(defun effect-ui-edit--on-kill ()
  "Send `cmdCancel' if the edit buffer is killed before committing."
  (when (and effect-ui-edit--conn effect-ui-edit--req-id (not effect-ui-edit--settled))
    (setq effect-ui-edit--settled t)
    (effect-ui-edit--cleanup-cmd effect-ui-edit--conn effect-ui-edit--req-id)
    (effect-ui-protocol-send-cmd-cancel effect-ui-edit--conn effect-ui-edit--req-id "killed")))

;; -----------------------------------------------------------------------------
;; Ref Commands (gotoNode, focus, measure)
;; -----------------------------------------------------------------------------

(defun effect-ui-commands--goto (conn req-id mount-id args)
  "Move point in MOUNT-ID's buffer to the start of `nodeId' from ARGS."
  (let* ((mount (gethash mount-id (effect-ui-connection-mounts conn)))
         (node-id (alist-get 'nodeId args))
         (node (and mount (effect-ui-dom--node mount node-id))))
    (cond
     ((null mount)
      (effect-ui-protocol-send-cmd-error conn req-id "MOUNT_NOT_FOUND"
                                         (format "Unknown mount %s" mount-id)))
     ((or (null node) (effect-ui-node-detached-p node))
      (effect-ui-protocol-send-cmd-error conn req-id "NODE_NOT_FOUND"
                                         (format "Node %s is not attached" node-id)))
     (t
      (with-current-buffer (effect-ui-mount-buffer mount)
        (let ((target (marker-position (effect-ui-node-start node))))
          (goto-char target)
          (when-let* ((win (get-buffer-window (current-buffer) t)))
            (set-window-point win target))))
      (effect-ui-protocol-send-cmd-result conn req-id t)))))

(defun effect-ui-commands--measure (conn req-id mount-id args)
  "Measure buffer & pixel geometry of `nodeId' in MOUNT-ID."
  (let* ((mount (gethash mount-id (effect-ui-connection-mounts conn)))
         (node-id (alist-get 'nodeId args))
         (node (and mount (effect-ui-dom--node mount node-id))))
    (if (or (null mount) (null node) (effect-ui-node-detached-p node))
        (effect-ui-protocol-send-cmd-result conn req-id nil)
      (with-current-buffer (effect-ui-mount-buffer mount)
        (let* ((s (marker-position (effect-ui-node-start node)))
               (e (marker-position (effect-ui-node-end node)))
               (line (line-number-at-pos s))
               (col (save-excursion (goto-char s) (current-column)))
               (rect `((startPoint . ,s)
                       (endPoint . ,e)
                       (line . ,line)
                       (column . ,col))))
          (when-let* ((win (get-buffer-window (current-buffer) t))
                      (posn (posn-at-point s win))
                      (xy (posn-x-y posn)))
            (setq rect (append rect
                               `((x . ,(car xy))
                                 (y . ,(cdr xy))))))
          (effect-ui-protocol-send-cmd-result conn req-id rect))))))

;; -----------------------------------------------------------------------------
;; Minibuffer / Completion Prompts & Dedicated Edit Buffer
;; -----------------------------------------------------------------------------

(defun effect-ui-commands--completion-table (args)
  "Expose optional candidate descriptions as native completion metadata."
  (let ((names (alist-get 'candidates args))
        (docs (alist-get 'descriptions args)))
    (if (not docs) names
      (let* ((pairs (cl-mapcar #'cons (append names nil) (append docs nil)))
             (width (+ 2 (apply #'max 0 (mapcar #'string-width (append names nil)))))
             (doc (lambda (name) (cdr (assoc name pairs)))))
        (lambda (string pred action)
          (if (eq action 'metadata)
              `(metadata (category . effect-ui-choice)
                         (effect-ui-description . ,doc)
                         (annotation-function .
                          ,(lambda (name)
                             (concat (make-string (max 2 (- width (string-width name))) ?\s)
                                     (car (split-string (or (funcall doc name) "") "\n"))))))
            (complete-with-action action names string pred)))))))

(defun effect-ui-commands--run-prompt (conn req-id prompt-fn)
  "Schedule PROMPT-FN outside the process filter with `C-g' & `cmdCancel' support."
  (let ((cancelled nil)
        (timer nil))
    (puthash
     req-id
     (lambda ()
       (setq cancelled t)
       (when (timerp timer) (cancel-timer timer))
       (when (> (minibuffer-depth) 0)
         (ignore-errors (abort-recursive-edit))))
     (effect-ui-connection-active-cmds conn))
    (setq timer
          (run-at-time
           0 nil
           (lambda ()
             (unless cancelled
               (condition-case err
                   (let ((result (funcall prompt-fn)))
                     (remhash req-id (effect-ui-connection-active-cmds conn))
                     (unless cancelled
                       (effect-ui-protocol-send-cmd-result conn req-id result)))
                 (quit
                  (remhash req-id (effect-ui-connection-active-cmds conn))
                  (unless cancelled
                    (effect-ui-protocol-send-cmd-cancel conn req-id "quit")))
                 (error
                  (remhash req-id (effect-ui-connection-active-cmds conn))
                  (unless cancelled
                    (effect-ui-protocol-send-cmd-error
                     conn req-id "PROMPT_ERROR" (error-message-string err)))))))))))

(defun effect-ui-commands--open-edit-buffer (conn req-id args)
  "Open a dedicated major-mode edit buffer for REQ-ID using ARGS."
  (let* ((content (or (alist-get 'content args) ""))
         (mode-name (alist-get 'mode args))
         (title (or (alist-get 'title args) "Edit"))
         (buf (generate-new-buffer (format "*Effect-UI Edit: %s*" title))))
    (with-current-buffer buf
      (insert content)
      (goto-char (point-min))
      (when (and (stringp mode-name) (> (length mode-name) 0))
        (let ((mode-sym (intern mode-name)))
          (when (fboundp mode-sym)
            (funcall mode-sym))))
      (setq-local effect-ui-edit--conn conn)
      (setq-local effect-ui-edit--req-id req-id)
      (setq-local effect-ui-edit--settled nil)
      (effect-ui-edit-buffer-mode 1))
    (puthash
     req-id
     (lambda ()
       (when (buffer-live-p buf)
         (with-current-buffer buf
           (setq effect-ui-edit--settled t))
         (kill-buffer buf)))
     (effect-ui-connection-active-cmds conn))
    (unless noninteractive
      (pop-to-buffer buf))
    buf))

;; -----------------------------------------------------------------------------
;; Capability-Scoped Custom RPC Command Registry
;; -----------------------------------------------------------------------------

(defvar effect-ui-commands--custom-handlers (make-hash-table :test 'equal)
  "Registry mapping custom RPC method names to trusted Emacs handler functions.
Each handler is called as (FN CONN REQ-ID MOUNT-ID ARGS) and must send a
`cmdResult', `cmdCancel', or `cmdError' response over CONN.")

(defun effect-ui-commands-register (method handler)
  "Register trusted Emacs HANDLER for capability-scoped RPC METHOD string.
This allows Emacs packages to expose explicit named operations to
`@effect/ui-emacs' apps without exposing arbitrary Elisp evaluation."
  (unless (and (stringp method) (> (length method) 0))
    (error "effect-ui-commands-register: METHOD must be a non-empty string"))
  (unless (functionp handler)
    (error "effect-ui-commands-register: HANDLER must be a function"))
  (puthash method handler effect-ui-commands--custom-handlers))

(defun effect-ui-commands-unregister (method)
  "Remove any registered custom RPC handler for METHOD."
  (remhash method effect-ui-commands--custom-handlers))

;; -----------------------------------------------------------------------------
;; Protocol Dispatch Registration
;; -----------------------------------------------------------------------------

(defun effect-ui-commands--handle-cmd (conn msg)
  "Handle an incoming `cmd' message MSG on CONN."
  (let ((req-id (alist-get 'reqId msg))
        (mount-id (alist-get 'mountId msg))
        (method (alist-get 'method msg))
        (args (alist-get 'args msg)))
    (pcase method
      ("ping"
       (effect-ui-protocol-send-cmd-result conn req-id "pong"))
      ("gotoNode"
       (effect-ui-commands--goto conn req-id mount-id args))
      ("focus"
       (effect-ui-commands--goto conn req-id mount-id args))
      ("measure"
       (effect-ui-commands--measure conn req-id mount-id args))
      ("message"
       (message "%s" (or (alist-get 'text args) ""))
       (effect-ui-protocol-send-cmd-result conn req-id t))
      ("readString"
       (effect-ui-commands--run-prompt
        conn req-id
        (lambda ()
          (read-string (or (alist-get 'prompt args) "Input: ")
                       (alist-get 'initialInput args)
                       nil
                       (alist-get 'defaultValue args)))))
      ("completingRead"
       (effect-ui-commands--run-prompt
        conn req-id
        (lambda ()
          (completing-read
            (or (alist-get 'prompt args) "Select: ")
            (effect-ui-commands--completion-table args)
           nil
           (let ((rm (alist-get 'requireMatch args)))
             (and rm (not (eq rm :false))))
           (alist-get 'initialInput args)
           nil
           (alist-get 'defaultValue args)))))
      ("completingReadMultiple"
       (effect-ui-commands--run-prompt
        conn req-id
        (lambda ()
          (vconcat
           (completing-read-multiple
             (or (alist-get 'prompt args) "Select (comma-separated): ")
             (alist-get 'candidates args)
            nil
            (let ((rm (alist-get 'requireMatch args)))
              (and rm (not (eq rm :false))))
            (alist-get 'initialInput args))))))
      ("yOrNP"
       (effect-ui-commands--run-prompt
        conn req-id
        (lambda ()
          (if (y-or-n-p (or (alist-get 'prompt args) "Confirm? ")) t :false))))
      ("readFileName"
       (effect-ui-commands--run-prompt
        conn req-id
        (lambda ()
          (read-file-name
           (or (alist-get 'prompt args) "File: ")
           (alist-get 'dir args)
           (alist-get 'defaultFilename args)
           (let ((mm (alist-get 'mustMatch args)))
             (and mm (not (eq mm :false))))))))
      ("editBuffer"
       (effect-ui-commands--open-edit-buffer conn req-id args))
      (_
       (if-let* ((custom-fn (gethash method effect-ui-commands--custom-handlers)))
           (condition-case err
               (funcall custom-fn conn req-id mount-id args)
             (error
              (effect-ui-protocol-send-cmd-error
               conn req-id "HANDLER_ERROR" (error-message-string err))))
         (effect-ui-protocol-send-cmd-error
          conn req-id "UNKNOWN_METHOD"
          (format "Unknown EmacsCommand method: %s" method)))))))

(defun effect-ui-commands--handle-cancel (conn msg)
  "Handle an incoming `cmdCancel' message MSG on CONN."
  (let* ((req-id (alist-get 'reqId msg))
         (cancel-fn (gethash req-id (effect-ui-connection-active-cmds conn))))
    (when cancel-fn
      (remhash req-id (effect-ui-connection-active-cmds conn))
      (funcall cancel-fn))))

(defun effect-ui-commands-attach-handlers (conn)
  "Attach `cmd' and `cmdCancel' RPC handlers onto CONN."
  (effect-ui-protocol-register-handler conn "cmd" #'effect-ui-commands--handle-cmd)
  (effect-ui-protocol-register-handler conn "cmdCancel" #'effect-ui-commands--handle-cancel))

(provide 'effect-ui-commands)
;;; effect-ui-commands.el ends here
