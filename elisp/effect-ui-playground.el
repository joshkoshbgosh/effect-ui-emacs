;;; effect-ui-playground.el --- Live Storybook-like playground for @effect/ui-emacs -*- lexical-binding: t; -*-

;; Copyright (C) 2026
;; Version: 0.1.0
;; Package-Requires: ((emacs "29.1"))
;; Keywords: ui, tools, processes

;;; Commentary:
;; Launches the interactive `@effect/ui-emacs' Component Playground ("Effect UI
;; Studio") inside Emacs with optional automatic hot-reload on save via Emacs's
;; built-in `filenotify' library.
;;
;; Quick start:
;;   (add-to-list 'load-path "~/Work/effect-ui-emacs/elisp")
;;   (require 'effect-ui-playground)
;;   M-x effect-ui-playground
;;
;; Or launch directly from a shell in a fresh Emacs frame:
;;   emacs -Q -L elisp -l effect-ui-playground -f effect-ui-playground

;;; Code:

(require 'effect-ui)
(require 'filenotify)

(defgroup effect-ui-playground nil
  "Interactive live-reloading playground for `@effect/ui-emacs'."
  :group 'effect-ui
  :prefix "effect-ui-playground-")

(defcustom effect-ui-playground-node-command "node"
  "Executable used to run the TypeScript playground backend (Node 22.6+/24+ or Bun)."
  :type 'string
  :group 'effect-ui-playground)

(defcustom effect-ui-playground-auto-reload t
  "When non-nil, automatically reload the playground when story `.ts' files are saved."
  :type 'boolean
  :group 'effect-ui-playground)

(defcustom effect-ui-playground-root
  (let ((this-file (or load-file-name buffer-file-name)))
    (if this-file
        (expand-file-name ".." (file-name-directory this-file))
      (expand-file-name "~/Work/effect-ui-emacs")))
  "Root directory of the `effect-ui-emacs' repository."
  :type 'directory
  :group 'effect-ui-playground)

(defvar effect-ui-playground--connection nil
  "Active `effect-ui-connection' for the playground subprocess.")

(defvar effect-ui-playground--watches nil
  "List of `file-notify' watch descriptors active for playground hot-reload.")

(defvar effect-ui-playground--reload-timer nil
  "Debounce timer for file-save hot-reloads.")

(defvar effect-ui-playground--current-story nil
  "Last active story ID so hot-reloads reopen the exact same story.")

(defconst effect-ui-playground-buffer-name "*Effect UI Playground*"
  "Name of the interactive playground buffer.")

(defun effect-ui-playground--entry-path ()
  "Return the absolute path to `examples/playground/src/main.ts'."
  (expand-file-name "examples/playground/src/main.ts" effect-ui-playground-root))

(defun effect-ui-playground--stories-dir ()
  "Return the absolute path to `examples/playground/src/stories/'."
  (expand-file-name "examples/playground/src/stories" effect-ui-playground-root))

(defun effect-ui-playground--stop-watches ()
  "Remove all active `file-notify' watches for the playground."
  (when (timerp effect-ui-playground--reload-timer)
    (cancel-timer effect-ui-playground--reload-timer)
    (setq effect-ui-playground--reload-timer nil))
  (dolist (w effect-ui-playground--watches)
    (ignore-errors (file-notify-rm-watch w)))
  (setq effect-ui-playground--watches nil))

(defun effect-ui-playground--on-file-event (event)
  "Handle a `file-notify' EVENT under the playground source directory."
  (let* ((action (nth 1 event))
         (file (nth 2 event)))
    (when (and (memq action '(changed created renamed))
               (stringp file)
               (string-suffix-p ".ts" file)
               (not (string-prefix-p ".#" (file-name-nondirectory file)))
               (get-buffer effect-ui-playground-buffer-name))
      (when (timerp effect-ui-playground--reload-timer)
        (cancel-timer effect-ui-playground--reload-timer))
      (setq effect-ui-playground--reload-timer
            (run-with-idle-timer
             0.18 nil
             (lambda ()
               (setq effect-ui-playground--reload-timer nil)
               (when (get-buffer effect-ui-playground-buffer-name)
                 (message "Effect UI Playground: reloading after save (%s)..."
                          (file-name-nondirectory file))
                 (effect-ui-playground-restart))))))))

(defun effect-ui-playground--start-watches ()
  "Start `file-notify' watches on playground source directories."
  (effect-ui-playground--stop-watches)
  (when effect-ui-playground-auto-reload
    (dolist (dir (list (expand-file-name "examples/playground/src" effect-ui-playground-root)
                       (effect-ui-playground--stories-dir)))
      (when (file-directory-p dir)
        (ignore-errors
          (push (file-notify-add-watch
                 dir '(change) #'effect-ui-playground--on-file-event)
                effect-ui-playground--watches))))))

(defun effect-ui-playground--stop-process ()
  "Terminate any running playground subprocess."
  (when effect-ui-playground--connection
    (let ((proc (effect-ui-connection-process effect-ui-playground--connection)))
      (when (and proc (process-live-p proc))
        (delete-process proc)))
    (setq effect-ui-playground--connection nil)))

(defun effect-ui-playground--detect-current-story ()
  "Read the current story ID from the playground buffer's root `data-story' attr."
  (when-let* ((buf (get-buffer effect-ui-playground-buffer-name)))
    (with-current-buffer buf
      (when-let* ((mount effect-ui-dom--mount))
        (let ((found nil))
          (maphash
           (lambda (_id node)
             (when (and (not found) (not (effect-ui-node-detached-p node)))
               (when-let* ((sid (gethash "data-story" (effect-ui-node-attrs node))))
                 (setq found sid))))
           (effect-ui-mount-nodes mount))
          found)))))

(defun effect-ui-playground--start (&optional story-id)
  "Spawn the playground subprocess, optionally starting on STORY-ID."
  (let* ((entry (effect-ui-playground--entry-path))
         (initial (or story-id effect-ui-playground--current-story))
         (process-environment
          (if (and (stringp initial) (> (length initial) 0))
              (cons (concat "EFFECT_UI_INITIAL_STORY=" initial) process-environment)
            process-environment)))
    (unless (file-exists-p entry)
      (user-error "Effect UI Playground entry not found at %s" entry))
    (effect-ui-playground--stop-process)
    (let ((conn (effect-ui-start-process
                 "effect-ui-playground"
                 (list effect-ui-playground-node-command entry))))
      (setq effect-ui-playground--connection conn)
      (effect-ui-playground--start-watches)
      conn)))

;;;###autoload
(defun effect-ui-playground (&optional story-id)
  "Launch the interactive `@effect/ui-emacs' Component Playground.
With optional STORY-ID, open directly to that story.  Live-reload on save is
enabled whenever `effect-ui-playground-auto-reload' is non-nil."
  (interactive)
  (effect-ui-playground--start story-id))

;;;###autoload
(defun effect-ui-playground-restart ()
  "Restart the `@effect/ui-emacs' playground backend, keeping the current story."
  (interactive)
  (let ((current (or (effect-ui-playground--detect-current-story)
                     effect-ui-playground--current-story)))
    (setq effect-ui-playground--current-story current)
    (effect-ui-playground--start current)))

;;;###autoload
(defun effect-ui-playground-edit-story (&optional story-file)
  "Open the TypeScript source for a playground story side-by-side for live editing."
  (interactive)
  (let* ((dir (effect-ui-playground--stories-dir))
         (file (or story-file
                   (read-file-name "Edit story file: " (file-name-as-directory dir) nil t))))
    (find-file-other-window file)
    (message "Save (%s) to hot-reload *Effect UI Playground* automatically."
             (substitute-command-keys "\\[save-buffer]"))))

;;;###autoload
(defun effect-ui-playground-stop ()
  "Stop the `@effect/ui-emacs' playground process and file watches."
  (interactive)
  (effect-ui-playground--stop-watches)
  (effect-ui-playground--stop-process)
  (when-let* ((buf (get-buffer effect-ui-playground-buffer-name)))
    (kill-buffer buf)))

(provide 'effect-ui-playground)
;;; effect-ui-playground.el ends here
