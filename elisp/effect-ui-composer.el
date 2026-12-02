;;; effect-ui-composer.el --- Compose & iterate on semantic UI sketches -*- lexical-binding: t; -*-
(require 'cl-lib)
(require 'subr-x)
(require 'effect-ui)
(require 'effect-ui-commands)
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
(defvar effect-ui-composer--current-file nil)

(defun effect-ui-composer--node-executable ()
  "Resolve `node' on `exec-path' with an NVM fallback for daemon sessions."
  (or (executable-find "node")
      (car (last (sort (file-expand-wildcards
                        (expand-file-name "~/.config/nvm/versions/node/*/bin/node"))
                       #'string<)))
      (user-error "Cannot find `node' executable for effect-ui-composer")))

(effect-ui-commands-register
 "composer/copy-brief"
 (lambda (conn req-id _mount-id args)
   (let ((text (alist-get 'text args)))
     (unless (stringp text)
       (error "Missing brief text"))
     (kill-new text)
     (message "Composer: copied feedback brief (%d chars)" (length text))
     (effect-ui-protocol-send-cmd-result
      conn req-id `((ok . t) (length . ,(length text)))))))

(defun effect-ui-composer--pick-sketch (&optional current-path)
  "Prompt for a `.json' sketch in the active sketch directory or via browse.
Returns the expanded path of the chosen file, or nil if the prompt is left empty."
  (let* ((ref-file (or effect-ui-composer--current-file current-path))
         (dir (if (and (stringp ref-file) (> (length ref-file) 0))
                  (file-name-directory (expand-file-name ref-file))
                default-directory))
         (files (if (and dir (file-directory-p dir))
                    (sort
                     (cl-remove-if
                      (lambda (name)
                        (file-directory-p (expand-file-name name dir)))
                      (directory-files dir nil "\\.json\\'" t))
                     #'string<)
                  nil))
         (browse-label "<Browse…>")
         (candidates (append files (list browse-label)))
         (choice (completing-read "Composer · Open sketch: " candidates nil nil)))
    (cond
     ((or (not (stringp choice)) (string-empty-p (string-trim choice)))
      nil)
     ((equal choice browse-label)
      (let ((picked (read-file-name
                     "Composer · Open sketch: "
                     dir nil t nil
                     (lambda (f)
                       (or (file-directory-p f)
                           (string-suffix-p ".json" f t))))))
        (and (stringp picked)
             (not (string-empty-p (string-trim picked)))
             (expand-file-name picked))))
     (t
      (expand-file-name (string-trim choice) dir)))))

(effect-ui-commands-register
 "composer/open-sketch"
 (lambda (conn req-id _mount-id args)
   (effect-ui-commands--run-prompt
    conn req-id
    (lambda ()
      (condition-case nil
          (let ((chosen (effect-ui-composer--pick-sketch
                         (alist-get 'currentPath args))))
            (cond
             ((null chosen)
              '((ok . :false) (cancelled . t)))
             ((or (file-remote-p chosen)
                  (file-directory-p chosen)
                  (not (string-suffix-p ".json" chosen t)))
              `((ok . :false)
                (cancelled . :false)
                (error . ,(format "Choose a local .json sketch file: %s"
                                  (file-name-nondirectory chosen)))))
             (t
              (run-at-time 0 nil #'effect-ui-composer-open-sketch chosen t)
              `((ok . t) (path . ,chosen)))))
        (quit
         '((ok . :false) (cancelled . t))))))))

;;;###autoload
(defun effect-ui-composer-open-sketch (file &optional force)
  "Open or switch the live UI Composer to sketch FILE.
If the composer is already showing FILE, raise its buffer and let the
live file watcher sync any external updates.  With FORCE non-nil, replace
any other running composer session without prompting."
  (interactive "fOpen sketch file: ")
  (let ((expanded (expand-file-name file)))
    (when (or (file-remote-p expanded) (file-directory-p expanded))
      (user-error "Choose a local sketch filename"))
    (let* ((conn effect-ui-composer--connection)
           (proc (and conn (effect-ui-connection-process conn)))
           (live (and proc (process-live-p proc))))
      (if (and live
               (not force)
               effect-ui-composer--current-file
               (equal (expand-file-name effect-ui-composer--current-file) expanded)
               (get-buffer "*Effect UI Composer*"))
          (progn
            (pop-to-buffer "*Effect UI Composer*")
            conn)
        (when live
          (unless (or force
                      (yes-or-no-p "Replace active composer? Unsaved edits will be lost. "))
            (user-error "Kept current sketch"))
          (effect-ui-stop conn))
        (setq effect-ui-composer--current-file expanded)
        (let ((default-directory (file-name-directory effect-ui-composer--entry)))
          (setq effect-ui-composer--connection
                (effect-ui-start-process
                 "effect-ui-composer"
                 (list (effect-ui-composer--node-executable)
                       effect-ui-composer--entry
                       expanded))))))))

;;;###autoload
(defun effect-ui-composer (file)
  "Start with the component picker. With a prefix, open a local sketch FILE."
  (interactive
   (list (if current-prefix-arg (read-file-name "Open or create sketch: ")
           (concat (make-temp-name (expand-file-name "sketch-" default-directory)) ".json"))))
  (effect-ui-composer-open-sketch file nil))

(easy-menu-add-item nil '("tools")
                    ["Open UI Composer…" effect-ui-composer
                     :help "Create a sketch or reopen a saved sketch"])

(provide 'effect-ui-composer)
;;; effect-ui-composer.el ends here
