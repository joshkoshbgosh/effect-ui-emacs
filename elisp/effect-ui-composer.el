;;; effect-ui-composer.el --- Compose semantic UI sketches -*- lexical-binding: t; -*-
(require 'effect-ui)
(require 'easymenu)

(defun effect-ui-composer--setup-palette ()
  "Give only the composer picker clickable, scrollable Vertico candidates."
  (when (and (string-prefix-p "Composer · " (or (minibuffer-prompt) ""))
             (bound-and-true-p vertico-mode)
             (require 'vertico-mouse nil t))
    (setq-local vertico-mouse-mode t)))

(add-hook 'minibuffer-setup-hook #'effect-ui-composer--setup-palette)

(defconst effect-ui-composer--entry
  (expand-file-name "../examples/playground/src/composer/main.ts"
                    (file-name-directory (or load-file-name buffer-file-name))))
(defvar effect-ui-composer--connection nil)

;;;###autoload
(defun effect-ui-composer (file)
  "Start with the component picker. With a prefix, open a local sketch FILE."
  (interactive
   (list (if current-prefix-arg (read-file-name "Open or create sketch: ")
           (concat (make-temp-name (expand-file-name "sketch-" default-directory)) ".json"))))
  (when (or (file-remote-p file) (file-directory-p file))
    (user-error "Choose a local sketch filename"))
  (when-let* ((conn effect-ui-composer--connection)
              (proc (effect-ui-connection-process conn))
              ((process-live-p proc)))
    (unless (yes-or-no-p "Replace active composer? Unsaved edits will be lost. ")
      (user-error "Kept current sketch"))
    (delete-process proc))
  (setq effect-ui-composer--connection
        (effect-ui-start-process "effect-ui-composer"
                                 (list "node" effect-ui-composer--entry
                                       (expand-file-name file)))))

(easy-menu-add-item nil '("tools")
                    ["Open UI Composer…" effect-ui-composer
                     :help "Create a sketch or reopen a saved sketch"])

(provide 'effect-ui-composer)
;;; effect-ui-composer.el ends here
