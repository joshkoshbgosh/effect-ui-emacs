;;; effect-ui-board.el --- Tuiboard-inspired primitive showcase for @effect/ui-emacs -*- lexical-binding: t; -*-
(require 'effect-ui)

(defconst effect-ui-board--entry
  (expand-file-name "../examples/playground/src/board/main.ts"
                    (file-name-directory (or load-file-name buffer-file-name))))

(defvar effect-ui-board--connection nil)

(defun effect-ui-board--node-executable ()
  "Resolve `node' on `exec-path' with an NVM fallback for daemon sessions."
  (or (executable-find "node")
      (car (last (sort (file-expand-wildcards
                        (expand-file-name "~/.config/nvm/versions/node/*/bin/node"))
                       #'string<)))
      (user-error "Cannot find `node' executable for effect-ui-board")))

;;;###autoload
(defun effect-ui-board ()
  "Open or restart the live `*Effect UI Board*' primitive showcase."
  (interactive)
  (when-let* ((conn effect-ui-board--connection)
              (proc (effect-ui-connection-process conn))
              ((process-live-p proc)))
    (effect-ui-stop conn))
  (let ((default-directory (file-name-directory effect-ui-board--entry)))
    (setq effect-ui-board--connection
          (effect-ui-start-process
           "effect-ui-board"
           (list (effect-ui-board--node-executable)
                 effect-ui-board--entry)))))

(provide 'effect-ui-board)
;;; effect-ui-board.el ends here
