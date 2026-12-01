;;; effect-ui-layout.el --- Chrome, font-lock, alignment & surfaces for @effect/ui-emacs -*- lexical-binding: t; -*-

;; Copyright (C) 2026
;; Version: 0.1.0
;; Package-Requires: ((emacs "29.1"))
;; Keywords: ui, tools, faces

;;; Commentary:
;; Provides Emacs-native layout, chrome, syntax highlighting, and surface
;; management for `@effect/ui-emacs':
;; - `headerLine', `modeLine', and `tabLine' propertized chrome rendering
;; - `code' and `diff' syntax highlighting harvested via Emacs font-lock / treesit
;; - Variable-pitch-safe `(space :align-to ...)' spacer specs
;; - `buffer', `sideWindow', and `childFrame' display & cleanup

;;; Code:

(require 'cl-lib)
(require 'font-lock)

(defconst effect-ui-layout-chrome-tags '(headerLine modeLine tabLine)
  "Tags rendered into buffer chrome (`header-line-format', etc.) rather than body.")

(defconst effect-ui-layout--language-modes
  '(("elisp" . (emacs-lisp-mode))
    ("emacs-lisp" . (emacs-lisp-mode))
    ("ts" . (typescript-ts-mode js-mode))
    ("typescript" . (typescript-ts-mode js-mode))
    ("tsx" . (tsx-ts-mode js-mode))
    ("js" . (js-ts-mode js-mode))
    ("javascript" . (js-ts-mode js-mode))
    ("json" . (json-ts-mode js-json-mode js-mode))
    ("python" . (python-ts-mode python-mode))
    ("py" . (python-ts-mode python-mode))
    ("sh" . (bash-ts-mode sh-mode))
    ("bash" . (bash-ts-mode sh-mode))
    ("diff" . (diff-mode))
    ("c" . (c-ts-mode c-mode))
    ("css" . (css-ts-mode css-mode))
    ("html" . (mhtml-mode html-mode))
    ("org" . (org-mode))
    ("markdown" . (markdown-mode text-mode)))
  "Ordered fallback list of Emacs major modes for `code' language names.")

(defun effect-ui-layout--resolve-mode (language)
  "Resolve LANGUAGE string to an available Emacs major-mode symbol, or nil."
  (when (and (stringp language) (> (length language) 0))
    (let* ((key (downcase language))
           (candidates (or (cdr (assoc key effect-ui-layout--language-modes))
                           (list (intern (concat key "-ts-mode"))
                                 (intern (concat key "-mode"))
                                 (intern key)))))
      (cl-find-if
       (lambda (mode)
         (and (fboundp mode)
              ;; Skip treesit modes whose grammar isn't installed
              (if (string-suffix-p "-ts-mode" (symbol-name mode))
                  (and (fboundp 'treesit-available-p)
                       (treesit-available-p)
                       (let ((lang (intern (string-remove-suffix "-ts-mode" (symbol-name mode)))))
                         (ignore-errors (treesit-ready-p lang t))))
                t)))
       candidates))))

(defun effect-ui-layout--copy-face-properties (str)
  "Return a copy of STR retaining only `face' text properties."
  (let ((out (substring-no-properties str))
        (len (length str))
        (pos 0))
    (while (< pos len)
      (let* ((next (next-single-property-change pos 'face str len))
             (face (get-text-property pos 'face str)))
        (when face
          (put-text-property pos next 'face face out))
        (setq pos next)))
    out))

(defun effect-ui-layout-fontify (source language)
  "Return SOURCE propertized with Emacs font-lock faces for LANGUAGE."
  (let ((text (if (stringp source) source "")))
    (if (= (length text) 0)
        ""
      (let ((mode (effect-ui-layout--resolve-mode language)))
        (if (null mode)
            text
          (with-current-buffer (get-buffer-create " *effect-ui-fontify*")
            (let ((inhibit-read-only t)
                  (inhibit-modification-hooks t)
                  (font-lock-verbose nil))
              (erase-buffer)
              (insert text)
              (condition-case nil
                  (progn
                    (unless (eq major-mode mode)
                      (delay-mode-hooks (funcall mode)))
                    (font-lock-mode 1)
                    (font-lock-ensure (point-min) (point-max))
                    (effect-ui-layout--copy-face-properties (buffer-string)))
                (error text)))))))))

(defun effect-ui-layout-spacer-string (align &optional right-width)
  "Build a variable-pitch-safe `(space :align-to ...)' string for ALIGN.
When ALIGN is \"right\" and RIGHT-WIDTH is a positive integer, align to
`(- right RIGHT-WIDTH)' so trailing content sits flush inside the right edge."
  (let ((spec
         (cond
          ((equal align "right")
           (if (and (numberp right-width) (> right-width 0))
               `(space :align-to (- right ,right-width))
             '(space :align-to right)))
          ((equal align "center") '(space :align-to center))
          ((equal align "left") nil)
          ((numberp align) (list 'space :align-to align))
          (t nil))))
    (if spec
        (propertize " " 'display spec)
      " ")))

(defun effect-ui-layout-chrome-tag-p (tag)
  "Return non-nil if TAG is a buffer chrome tag (`headerLine', `modeLine', `tabLine')."
  (memq tag effect-ui-layout-chrome-tags))

(defun effect-ui-layout-render-node-string (mount node)
  "Render NODE's subtree in MOUNT into a propertized string (for chrome lines)."
  (cond
   ((null node) "")
   ((eq (effect-ui-node-kind node) 'text)
    (let* ((str (copy-sequence (or (effect-ui-node-text node) "")))
           (face (effect-ui-dom--compose-faces mount node)))
      (when (and face (> (length str) 0))
        (put-text-property 0 (length str) 'face face str))
      str))
   ((eq (effect-ui-node-tag node) 'spacer)
    (effect-ui-layout-spacer-string (gethash "align" (effect-ui-node-props node))))
   (t
    (let* ((child-nodes (mapcar (lambda (cid) (effect-ui-dom--node mount cid))
                                (effect-ui-node-children node)))
           ;; First render non-spacer children so right-aligned spacers know exact trailing width.
           (rendered (mapcar (lambda (cn)
                               (if (and cn (eq (effect-ui-node-tag cn) 'spacer))
                                   (cons 'spacer (gethash "align" (effect-ui-node-props cn)))
                                 (effect-ui-layout-render-node-string mount cn)))
                             child-nodes))
           (parts
            (cl-loop for tail on rendered
                     for item = (car tail)
                     collect
                     (if (and (consp item) (eq (car item) 'spacer))
                         (let* ((align (cdr item))
                                (trail-w (if (equal align "right")
                                             (cl-loop for rest in (cdr tail)
                                                      when (stringp rest)
                                                      sum (string-width rest))
                                           0)))
                           (effect-ui-layout-spacer-string align trail-w))
                       item)))
           (face (effect-ui-dom--compose-faces mount node))
           (help (gethash "helpEcho" (effect-ui-node-props node))))
      (let ((joined (apply #'concat parts)))
        (when (and face (> (length joined) 0))
          ;; Preserve inner explicit faces while defaulting unstyled ranges
          (let ((pos 0)
                (len (length joined)))
            (while (< pos len)
              (let ((next (next-single-property-change pos 'face joined len)))
                (unless (get-text-property pos 'face joined)
                  (put-text-property pos next 'face face joined))
                (setq pos next)))))
        (when (and help (> (length joined) 0))
          (put-text-property 0 (length joined) 'help-echo help joined))
        joined)))))

(defun effect-ui-layout--find-chrome-node (mount tag)
  "Find the first attached chrome node of TAG under MOUNT's root."
  (let ((found nil))
    (cl-labels
        ((walk (node)
           (when (and node (not found))
             (if (eq (effect-ui-node-tag node) tag)
                 (setq found node)
               (dolist (cid (effect-ui-node-children node))
                 (walk (effect-ui-dom--node mount cid)))))))
      (walk (effect-ui-mount-root mount)))
    found))

(defun effect-ui-layout--escape-mode-line (str)
  "Escape literal `%' signs in STR so `mode-line-format' renders them verbatim."
  (if (and (stringp str) (string-search "%" str))
      (replace-regexp-in-string "%" "%%" str t t)
    str))

(defun effect-ui-layout-sync-chrome (mount)
  "Synchronize buffer-local header/mode/tab lines from MOUNT's chrome nodes."
  (with-current-buffer (effect-ui-mount-buffer mount)
    (let ((hdr (effect-ui-layout--find-chrome-node mount 'headerLine))
          (ml (effect-ui-layout--find-chrome-node mount 'modeLine))
          (tl (effect-ui-layout--find-chrome-node mount 'tabLine)))
      (if hdr
          (setq-local header-line-format
                      (effect-ui-layout--escape-mode-line
                       (effect-ui-layout-render-node-string mount hdr)))
        (when (local-variable-p 'header-line-format)
          (kill-local-variable 'header-line-format)))
      (if ml
          (setq-local mode-line-format
                      (effect-ui-layout--escape-mode-line
                       (effect-ui-layout-render-node-string mount ml)))
        (when (local-variable-p 'mode-line-format)
          (kill-local-variable 'mode-line-format)))
      (if tl
          (setq-local tab-line-format
                      (effect-ui-layout--escape-mode-line
                       (effect-ui-layout-render-node-string mount tl)))
        (when (local-variable-p 'tab-line-format)
          (kill-local-variable 'tab-line-format))))))

;; -----------------------------------------------------------------------------
;; Surfaces (buffer, sideWindow, childFrame)
;; -----------------------------------------------------------------------------

(defun effect-ui-layout-display-surface (mount)
  "Display MOUNT's buffer according to its `surface' specification.
Returns any created child frame (stored on MOUNT for cleanup) or nil."
  (let* ((surface (effect-ui-mount-surface mount))
         (buf (effect-ui-mount-buffer mount))
         (kind (or (alist-get 'kind surface) "buffer"))
         (display (alist-get 'display surface)))
    (unless noninteractive
      (pcase kind
        ("buffer"
         ;; If BUF is already visible in a window (e.g. during hot-reload or
         ;; remount), keep it in place instead of duplicating it into whatever
         ;; other window happens to be selected.
         (unless (get-buffer-window buf 'visible)
           (pcase display
             ("switch"
              (if (minibuffer-window-active-p (selected-window))
                  (display-buffer buf)
                (switch-to-buffer buf)))
             ("pop" (pop-to-buffer buf))
             (_ nil)))
         nil)
        ("sideWindow"
         (let ((side (intern (or (alist-get 'side surface) "bottom"))))
           (display-buffer-in-side-window
            buf `((side . ,side) (slot . 0) (window-height . 0.3))))
         nil)
        ("childFrame"
         (if (or (display-graphic-p)
                 (featurep 'tty-child-frames)
                 (>= emacs-major-version 31))
             (let ((frame (make-frame
                           `((parent-frame . ,(selected-frame))
                             (minibuffer . nil)
                             (undecorated . t)
                             (internal-border-width . 1)
                             (width . 50)
                             (height . 14)
                             (visibility . t)))))
               (with-selected-frame frame
                 (switch-to-buffer buf))
               frame)
           (display-buffer-in-side-window buf '((side . bottom) (window-height . 0.3)))
           nil))
        (_ nil)))))

(provide 'effect-ui-layout)
;;; effect-ui-layout.el ends here
