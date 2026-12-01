;;; effect-ui-input.el --- Point focus & inline editable fields for @effect/ui-emacs -*- lexical-binding: t; -*-

;; Copyright (C) 2026
;; Version: 0.1.0
;; Package-Requires: ((emacs "29.1"))
;; Keywords: ui, tools

;;; Commentary:
;; Implements point-centric focus tracking (`pointEnter' / `pointLeave',
;; `focus' / `blur', and editable-region extension hooks) plus inline editable
;; buffer fields (`input' and `textarea') with `field' bounds, read-only
;; protection outside fields, placeholder overlays, and `after-change-functions'
;; event emission.

;;; Code:

(require 'cl-lib)
(require 'color)
(require 'effect-ui-protocol)
(require 'effect-ui-dom)

(defface effect-ui-input-placeholder
  '((t :slant italic))
  "Face for placeholder text inside empty `@effect/ui-emacs' inline fields.
When `:foreground' is unspecified (the default), a muted yet WCAG-AA
readable foreground is blended automatically from the field's foreground
and background colors."
  :group 'effect-ui)

(defvar-local effect-ui-input--last-editable-node-id nil
  "Node ID of the editable field point was inside on the previous command.")

(defvar-local effect-ui-input--in-user-edit nil
  "Non-nil while applying `after-change-functions' cleanup inside an inline field.")

(defun effect-ui-input-backward-delete-char (&optional n)
  "Delete N characters backward inside the active inline editable field."
  (interactive "p")
  (let* ((count (or n 1))
         (mount effect-ui-dom--mount)
         (node (and mount (effect-ui-input-find-editable-node mount (point)))))
    (when (and node (not (effect-ui-input--node-disabled-p node)))
      (let* ((s (marker-position (effect-ui-node-start node)))
             (avail (- (point) s)))
        (when (> avail 0)
          (delete-char (- (min count avail))))))))

(defun effect-ui-input-delete-char (&optional n)
  "Delete N characters forward inside the active inline editable field."
  (interactive "p")
  (let* ((count (or n 1))
         (mount effect-ui-dom--mount)
         (node (and mount (effect-ui-input-find-editable-node mount (point)))))
    (when (and node (not (effect-ui-input--node-disabled-p node)))
      (let* ((val-end (1- (marker-position (effect-ui-node-content-end node))))
             (avail (- val-end (point))))
        (when (> avail 0)
          (delete-char (min count avail)))))))

(defun effect-ui-input-kill-to-end ()
  "Kill text from point to the end of the active inline editable field."
  (interactive)
  (let* ((mount effect-ui-dom--mount)
         (node (and mount (effect-ui-input-find-editable-node mount (point)))))
    (when (and node (not (effect-ui-input--node-disabled-p node)))
      (let ((val-end (1- (marker-position (effect-ui-node-content-end node)))))
        (when (< (point) val-end)
          (kill-region (point) val-end))))))

(defun effect-ui-input-backward-kill-word ()
  "Kill word backward clamped to the start of the active inline editable field."
  (interactive)
  (let* ((mount effect-ui-dom--mount)
         (node (and mount (effect-ui-input-find-editable-node mount (point)))))
    (when (and node (not (effect-ui-input--node-disabled-p node)))
      (let* ((s (marker-position (effect-ui-node-start node)))
             (orig (point))
             (target (save-excursion
                       (backward-word 1)
                       (max s (point)))))
        (when (< target orig)
          (kill-region target orig))))))

(defun effect-ui-input-field-ret ()
  "Handle RET inside an editable field: submit `input' or insert newline in `textarea'."
  (interactive)
  (let* ((mount effect-ui-dom--mount)
         (node (and mount (effect-ui-input-find-editable-node mount (point)))))
    (when (and node (not (effect-ui-input--node-disabled-p node)))
      (if (eq (effect-ui-node-tag node) 'textarea)
          (insert "\n")
        (effect-ui-input-submit-at-point)))))

(defvar effect-ui-input-field-map
  (let ((map (make-sparse-keymap)))
    ;; Counteract `suppress-keymap' from `special-mode-map' (which remaps
    ;; `self-insert-command' to `undefined') and restore normal printable
    ;; character insertion over single-key shortcuts (`q', `g', `SPC', etc.).
    (define-key map [remap self-insert-command] #'self-insert-command)
    (cl-loop for ch from 32 to 126
             do (define-key map (vector ch) #'self-insert-command))
    (keymap-set map "DEL" #'effect-ui-input-backward-delete-char)
    (keymap-set map "<backspace>" #'effect-ui-input-backward-delete-char)
    (keymap-set map "C-h" #'effect-ui-input-backward-delete-char)
    (keymap-set map "C-d" #'effect-ui-input-delete-char)
    (keymap-set map "<deletechar>" #'effect-ui-input-delete-char)
    (keymap-set map "M-DEL" #'effect-ui-input-backward-kill-word)
    (keymap-set map "C-<backspace>" #'effect-ui-input-backward-kill-word)
    (keymap-set map "C-k" #'effect-ui-input-kill-to-end)
    (keymap-set map "RET" #'effect-ui-input-field-ret)
    (keymap-set map "<return>" #'effect-ui-input-field-ret)
    (keymap-set map "TAB" #'effect-ui-next-interactive)
    (keymap-set map "<tab>" #'effect-ui-next-interactive)
    (keymap-set map "<backtab>" #'effect-ui-prev-interactive)
    (keymap-set map "S-TAB" #'effect-ui-prev-interactive)
    map)
  "Text-property keymap active while point is inside an inline `input'/`textarea'.")

(defun effect-ui-input--editable-tag-p (node)
  "Return non-nil if NODE is an `input' or `textarea' element."
  (and node
       (eq (effect-ui-node-kind node) 'element)
       (memq (effect-ui-node-tag node) '(input textarea))))

(defun effect-ui-input--node-disabled-p (node)
  "Return non-nil if NODE has a truthy `disabled' prop."
  (let ((d (gethash "disabled" (effect-ui-node-props node))))
    (and d (not (eq d :false)))))

(defun effect-ui-input-field-value (node)
  "Read the current logical string value of attached editable field NODE."
  (when (and (effect-ui-input--editable-tag-p node)
             (not (effect-ui-node-detached-p node)))
    (let* ((s (marker-position (effect-ui-node-start node)))
           (ce (marker-position (effect-ui-node-content-end node)))
           (val-end (max s (1- ce))))
      (buffer-substring-no-properties s val-end))))

(defun effect-ui-input-find-editable-node (mount pos)
  "Return the attached editable `effect-ui-node' containing POS in MOUNT, or nil."
  (let* ((nid (or (get-text-property pos 'effect-ui-node-id)
                  (and (> pos (point-min))
                       (get-text-property (1- pos) 'effect-ui-node-id))))
         (node (and nid (effect-ui-dom--node mount nid))))
    (when (and (effect-ui-input--editable-tag-p node)
               (not (effect-ui-node-detached-p node)))
      (let ((s (marker-position (effect-ui-node-start node)))
            (ce (marker-position (effect-ui-node-content-end node))))
        (when (and (<= s pos) (< pos ce))
          node)))))

(defun effect-ui-input--normalize-face-list (face)
  "Normalize FACE spec into a list of face entries suitable for composition."
  (cond
   ((null face) nil)
   ((and (consp face) (keywordp (car face))) (list face))
   ((listp face) face)
   (t (list face))))

(defun effect-ui-input--parse-color (color)
  "Parse COLOR string into an `(R G B)' triple in [0.0, 1.0], or nil.
Parses hex colors directly so results remain exact in daemon/batch frames,
falling back to `color-name-to-rgb' for named colors."
  (when (and (stringp color)
             (not (member color '("unspecified" "unspecified-fg" "unspecified-bg"))))
    (cond
     ((string-match
       "^#\\([0-9a-fA-F]\\{2\\}\\)\\([0-9a-fA-F]\\{2\\}\\)\\([0-9a-fA-F]\\{2\\}\\)$"
       color)
      (list (/ (string-to-number (match-string 1 color) 16) 255.0)
            (/ (string-to-number (match-string 2 color) 16) 255.0)
            (/ (string-to-number (match-string 3 color) 16) 255.0)))
     ((string-match
       "^#\\([0-9a-fA-F]\\{4\\}\\)\\([0-9a-fA-F]\\{4\\}\\)\\([0-9a-fA-F]\\{4\\}\\)$"
       color)
      (list (/ (string-to-number (match-string 1 color) 16) 65535.0)
            (/ (string-to-number (match-string 2 color) 16) 65535.0)
            (/ (string-to-number (match-string 3 color) 16) 65535.0)))
     ((string-match
       "^#\\([0-9a-fA-F]\\)\\([0-9a-fA-F]\\)\\([0-9a-fA-F]\\)$"
       color)
      (list (/ (string-to-number (match-string 1 color) 16) 15.0)
            (/ (string-to-number (match-string 2 color) 16) 15.0)
            (/ (string-to-number (match-string 3 color) 16) 15.0)))
     (t
      (color-name-to-rgb color)))))

(defun effect-ui-input--valid-color (val)
  "Return VAL if it is a concrete color string recognized by `effect-ui-input--parse-color'."
  (when (effect-ui-input--parse-color val)
    val))

(defun effect-ui-input--target-frame ()
  "Return the display frame showing the current buffer, or a live GUI/selected frame."
  (or (when-let* ((win (get-buffer-window (current-buffer) t)))
        (window-frame win))
      (cl-find-if #'display-graphic-p (frame-list))
      (selected-frame)))

(defun effect-ui-input--resolve-face-color (spec attr &optional frame)
  "Resolve concrete color string for face ATTR (`:foreground' or `:background') from SPEC."
  (cond
   ((null spec) nil)
   ((symbolp spec)
    (when (facep spec)
      (effect-ui-input--valid-color (face-attribute spec attr frame t))))
   ((and (consp spec) (keywordp (car spec)))
    (or (effect-ui-input--valid-color (plist-get spec attr))
        (when-let* ((inh (plist-get spec :inherit)))
          (effect-ui-input--resolve-face-color inh attr frame))))
   ((listp spec)
    (cl-some (lambda (item) (effect-ui-input--resolve-face-color item attr frame)) spec))
   (t nil)))

(defun effect-ui-input--relative-luminance (rgb)
  "Return WCAG 2.1 relative luminance for RGB triple `(R G B)' in [0.0, 1.0]."
  (pcase-let ((`(,r ,g ,b)
               (mapcar (lambda (c)
                         (if (<= c 0.03928)
                             (/ c 12.92)
                           (expt (/ (+ c 0.055) 1.055) 2.4)))
                       rgb)))
    (+ (* 0.2126 r) (* 0.7152 g) (* 0.0722 b))))

(defun effect-ui-input--contrast-ratio (rgb1 rgb2)
  "Return WCAG 2.1 contrast ratio between RGB1 and RGB2."
  (let ((l1 (effect-ui-input--relative-luminance rgb1))
        (l2 (effect-ui-input--relative-luminance rgb2)))
    (/ (+ (max l1 l2) 0.05) (+ (min l1 l2) 0.05))))

(defun effect-ui-input--blend-placeholder-fg (fg-rgb bg-rgb)
  "Blend FG-RGB toward BG-RGB to produce a muted yet WCAG-AA readable hex color."
  (let ((chosen nil))
    (dolist (alpha '(0.75 0.82 0.90 0.96 1.0))
      (unless chosen
        (let ((cand (cl-mapcar (lambda (f b) (+ (* alpha f) (* (- 1.0 alpha) b)))
                               fg-rgb bg-rgb)))
          (when (or (>= (effect-ui-input--contrast-ratio cand bg-rgb) 4.5)
                    (= alpha 1.0))
            (setq chosen cand)))))
    (color-rgb-to-hex (nth 0 chosen) (nth 1 chosen) (nth 2 chosen) 2)))

(defun effect-ui-input--placeholder-face (field-face)
  "Build a legible placeholder face spec layered over FIELD-FACE."
  (let* ((frame (effect-ui-input--target-frame))
         (field-faces (effect-ui-input--normalize-face-list (or field-face 'widget-field)))
         (custom-fg (effect-ui-input--resolve-face-color
                     'effect-ui-input-placeholder :foreground frame)))
    (if custom-fg
        (cons 'effect-ui-input-placeholder field-faces)
      (let* ((fg (or (effect-ui-input--resolve-face-color field-faces :foreground frame)
                     (effect-ui-input--resolve-face-color 'default :foreground frame)))
             (bg (or (effect-ui-input--resolve-face-color field-faces :background frame)
                     (effect-ui-input--resolve-face-color 'default :background frame)))
             (fg-rgb (effect-ui-input--parse-color fg))
             (bg-rgb (effect-ui-input--parse-color bg))
             (blended (and fg-rgb bg-rgb
                           (effect-ui-input--blend-placeholder-fg fg-rgb bg-rgb))))
        (if blended
            (cons (list :foreground blended :inherit 'effect-ui-input-placeholder)
                  field-faces)
          (cons 'effect-ui-input-placeholder field-faces))))))

(defun effect-ui-input-sync-placeholder (node &optional field-face)
  "Update or clear the placeholder overlay on attached editable NODE.
FIELD-FACE, when provided, is the composed face of the field so the
placeholder inherits its background and border with legible contrast."
  (when (and (effect-ui-input--editable-tag-p node)
             (not (effect-ui-node-detached-p node)))
    (let* ((s (marker-position (effect-ui-node-start node)))
           (ce (marker-position (effect-ui-node-content-end node)))
           (empty-p (= s (1- ce)))
           (placeholder (gethash "placeholder" (effect-ui-node-props node)))
           (hidden (let ((h (gethash "hidden" (effect-ui-node-props node))))
                     (and h (not (eq h :false)))))
           (ov (effect-ui-node-placeholder-overlay node)))
      (if (and empty-p (not hidden) (stringp placeholder) (> (length placeholder) 0))
          (let ((pface (effect-ui-input--placeholder-face
                        (or field-face
                            (and effect-ui-dom--mount
                                 (effect-ui-dom--compose-faces effect-ui-dom--mount node))
                            'widget-field))))
            (unless ov
              (setq ov (make-overlay (1- ce) ce))
              (setf (effect-ui-node-placeholder-overlay node) ov))
            (move-overlay ov (1- ce) ce)
            (overlay-put ov 'before-string
                         (propertize placeholder 'face pface 'cursor t)))
        (when ov
          (delete-overlay ov)
          (setf (effect-ui-node-placeholder-overlay node) nil))))))

(defun effect-ui-input--refresh-all-placeholders (&rest _)
  "Refresh inline placeholder overlays across live `effect-ui-mode' buffers."
  (dolist (buf (buffer-list))
    (when (buffer-live-p buf)
      (with-current-buffer buf
        (when (and (derived-mode-p 'effect-ui-mode) effect-ui-dom--mount)
          (let ((mount effect-ui-dom--mount))
            (maphash
             (lambda (_id node)
               (when (and (effect-ui-input--editable-tag-p node)
                          (not (effect-ui-node-detached-p node))
                          (effect-ui-node-placeholder-overlay node))
                 (effect-ui-input-sync-placeholder
                  node
                  (or (effect-ui-dom--compose-faces mount node) 'widget-field))))
             (effect-ui-mount-nodes mount))))))))

(when (boundp 'enable-theme-functions)
  (add-hook 'enable-theme-functions #'effect-ui-input--refresh-all-placeholders))

(defun effect-ui-input-style-field (mount node)
  "Apply editable field text properties, sentinel guards, and placeholder on NODE."
  (when (and (effect-ui-input--editable-tag-p node)
             (not (effect-ui-node-detached-p node)))
    (let* ((s (marker-position (effect-ui-node-start node)))
           (ce (marker-position (effect-ui-node-content-end node)))
           (val-end (max s (1- ce)))
           (nid (effect-ui-node-id node))
           (disabled (effect-ui-input--node-disabled-p node))
           (face (or (effect-ui-dom--compose-faces mount node) 'widget-field)))
      ;; Ensure the character immediately preceding the field doesn't block
      ;; insertion at `s' with sticky `read-only'.
      (when (> s (point-min))
        (put-text-property (1- s) s 'rear-nonsticky '(read-only)))
      ;; Value region [s, val-end)
      (when (< s val-end)
        (put-text-property s val-end 'effect-ui-node-id nid)
        (put-text-property s val-end 'effect-ui-editable (not disabled))
        (put-text-property s val-end 'field nid)
        (put-text-property s val-end 'face face)
        (if disabled
            (progn
              (put-text-property s val-end 'read-only t)
              (remove-text-properties s val-end '(keymap nil)))
          (remove-text-properties s val-end '(read-only nil))
          (put-text-property s val-end 'keymap effect-ui-input-field-map)))
      ;; Sentinel char [val-end, ce): read-only without front-sticky so typing
      ;; at `val-end' inserts before it while C-d cannot destroy the field.
      (when (< val-end ce)
        (put-text-property val-end ce 'effect-ui-node-id nid)
        (put-text-property val-end ce 'effect-ui-editable (not disabled))
        (put-text-property val-end ce 'field nid)
        (put-text-property val-end ce 'face face)
        (put-text-property val-end ce 'read-only t)
        (if disabled
            (remove-text-properties val-end ce '(keymap nil))
          (put-text-property val-end ce 'keymap effect-ui-input-field-map))
        (remove-text-properties val-end ce '(front-sticky nil)))
      (effect-ui-input-sync-placeholder node face))))

;; -----------------------------------------------------------------------------
;; Before/After Change Guards & Value Event Emission
;; -----------------------------------------------------------------------------

(defun effect-ui-input--before-change (beg end)
  "Guard user buffer edits so only non-disabled editable field spans can change."
  (when (and effect-ui-dom--mount
             (not inhibit-read-only)
             (not effect-ui-dom--in-commit)
             (not effect-ui-input--in-user-edit))
    (let* ((mount effect-ui-dom--mount)
           (node (effect-ui-input-find-editable-node mount beg)))
      (unless (and node
                   (not (effect-ui-input--node-disabled-p node))
                   (let ((s (marker-position (effect-ui-node-start node)))
                         (val-end (1- (marker-position (effect-ui-node-content-end node)))))
                     (and (<= s beg) (<= end val-end))))
        (signal 'buffer-read-only (list (current-buffer)))))))

(defun effect-ui-input--after-change (beg end _old-len)
  "Sync field properties and emit an `input' event after a user edit."
  (when (and effect-ui-dom--mount
             (not effect-ui-dom--in-commit)
             (not effect-ui-input--in-user-edit))
    (let* ((mount effect-ui-dom--mount)
           ;; Look up at `end' first: freshly inserted chars at `beg' may not
           ;; carry `effect-ui-node-id' yet, while the sentinel at `end' always does.
           (node (or (effect-ui-input-find-editable-node mount end)
                     (effect-ui-input-find-editable-node mount beg))))
      (when node
        (let ((effect-ui-input--in-user-edit t)
              (inhibit-read-only t)
              (inhibit-modification-hooks t))
          (effect-ui-input-style-field mount node))
        (let* ((val (effect-ui-input-field-value node))
               (s (marker-position (effect-ui-node-start node)))
               (cursor (max 0 (min (length val) (- (point) s)))))
          (puthash "value" val (effect-ui-node-props node))
          (when (assoc "input" (effect-ui-node-events node))
            (effect-ui-protocol-send
             (effect-ui-mount-conn mount)
             `((op . "event")
               (mountId . ,(effect-ui-mount-id mount))
               (nodeId . ,(effect-ui-node-id node))
               (event . "input")
               (payload . ((value . ,val)
                           (cursor . ,cursor)))))))))))

;; -----------------------------------------------------------------------------
;; Point-Centric Focus & Editable Transition Tracking
;; -----------------------------------------------------------------------------

(defun effect-ui-input--emit-simple (mount node-id event-name payload)
  "Send EVENT-NAME on NODE-ID in MOUNT with PAYLOAD."
  (effect-ui-protocol-send
   (effect-ui-mount-conn mount)
   `((op . "event")
     (mountId . ,(effect-ui-mount-id mount))
     (nodeId . ,node-id)
     (event . ,event-name)
     (payload . ,payload))))

(defun effect-ui-input-check-point ()
  "Track point movement across nodes and editable fields (`post-command-hook')."
  (when-let* ((mount effect-ui-dom--mount))
    (let* ((pos (point))
           (new-nid (or (get-text-property pos 'effect-ui-node-id)
                        (and (> pos (point-min))
                             (get-text-property (1- pos) 'effect-ui-node-id))))
           (old-nid (effect-ui-mount-last-point-node-id mount))
           (edit-node (effect-ui-input-find-editable-node mount pos))
           (new-edit-id (and edit-node
                             (not (effect-ui-input--node-disabled-p edit-node))
                             (effect-ui-node-id edit-node)))
           (old-edit-id effect-ui-input--last-editable-node-id))
      ;; 1. Leave / blur old target before entering / focusing new target
      (unless (eql new-nid old-nid)
        (when old-nid
          (when-let* ((match (effect-ui-dom--find-handler-ancestor
                              mount old-nid '("pointLeave"))))
            (effect-ui-input--emit-simple
             mount (car match) "pointLeave" `((point . ,pos)))))
        (setf (effect-ui-mount-last-point-node-id mount) new-nid))
      (unless (eql new-edit-id old-edit-id)
        (when old-edit-id
          (when-let* ((old-node (effect-ui-dom--node mount old-edit-id)))
            (when (assoc "blur" (effect-ui-node-events old-node))
              (effect-ui-input--emit-simple mount old-edit-id "blur" nil)))
          (run-hooks 'effect-ui-leave-editable-hook)))
      ;; 2. Enter / focus new target
      (unless (eql new-nid old-nid)
        (when new-nid
          (when-let* ((match (effect-ui-dom--find-handler-ancestor
                              mount new-nid '("pointEnter"))))
            (effect-ui-input--emit-simple
             mount (car match) "pointEnter" `((point . ,pos))))))
      (unless (eql new-edit-id old-edit-id)
        (setq effect-ui-input--last-editable-node-id new-edit-id)
        (when new-edit-id
          (when (assoc "focus" (effect-ui-node-events edit-node))
            (effect-ui-input--emit-simple mount new-edit-id "focus" nil))
          (run-hooks 'effect-ui-enter-editable-hook))))))

(defun effect-ui-input-submit-at-point ()
  "Emit `submit' on the editable field at point, if any.  Returns non-nil if sent."
  (when-let* ((mount effect-ui-dom--mount)
              (node (effect-ui-input-find-editable-node mount (point))))
    (let* ((val (effect-ui-input-field-value node))
           (s (marker-position (effect-ui-node-start node)))
           (cursor (max 0 (min (length val) (- (point) s)))))
      (when (assoc "submit" (effect-ui-node-events node))
        (effect-ui-input--emit-simple
         mount (effect-ui-node-id node) "submit"
         `((value . ,val) (cursor . ,cursor)))
        t))))

(defun effect-ui-input-setup-buffer ()
  "Install buffer-local input tracking hooks in an `effect-ui-mode' buffer."
  (add-hook 'before-change-functions #'effect-ui-input--before-change nil t)
  (add-hook 'after-change-functions #'effect-ui-input--after-change nil t)
  (add-hook 'post-command-hook #'effect-ui-input-check-point nil t))

(provide 'effect-ui-input)
;;; effect-ui-input.el ends here
