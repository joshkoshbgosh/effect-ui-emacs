;;; effect-ui-dom.el --- Marker-span buffer DOM engine for @effect/ui-emacs -*- lexical-binding: t; -*-

;; Copyright (C) 2026
;; Version: 0.1.0
;; Package-Requires: ((emacs "29.1"))
;; Keywords: ui, tools

;;; Commentary:
;; Implements the tree-aware marker-span buffer DOM engine for `@effect/ui-emacs'.
;;
;; Every attached node keeps three non-advancing markers (`start', `content-end',
;; `end') maintaining the strict nesting invariant:
;;   P.start <= C1.start <= C1.content-end <= C1.end <= ... <= Cn.end <= P.content-end <= P.end
;;
;; - Line-terminating block tags (`row', `heading', `listItem', `tableRow',
;;   `separator', `br') own a trailing newline between `content-end' and `end'.
;; - Grouping tags (`root', `buffer', `section', `box', `col', `list', `table')
;;   group children without adding spurious blank lines.
;; - Style/face/keymap/hidden updates run on a property-only fast path without
;;   mutating buffer text.
;; - Structural commits snapshot `(node-at-point . offset)' and per-window
;;   `window-start', apply the full op batch in one `inhibit-read-only'
;;   transaction, and restore point and scroll positions cleanly.

;;; Code:

(require 'cl-lib)
(require 'effect-ui-protocol)
(require 'effect-ui-layout)

(defconst effect-ui-dom--line-block-tags
  '(row heading listItem tableRow separator code diff)
  "Tags that own a trailing newline between `content-end' and `end'.")

(defconst effect-ui-dom--tag-default-faces
  '((b . bold)
    (i . italic)
    (u . underline)
    (heading . bold)
    (button . button)
    (link . link)
    (badge . bold)
    (separator . shadow))
  "Default Emacs face symbols associated with built-in tags.")

(cl-defstruct (effect-ui-node
               (:constructor effect-ui-node-create)
               (:copier nil))
  "A single node in a mounted `effect-ui' buffer DOM."
  id
  kind          ; 'element | 'text | 'container
  tag           ; symbol ('root 'row 'button '#text ...)
  (parent nil)  ; parent node id or nil
  (children nil) ; ordered list of child node ids
  (start nil)       ; marker (insertion-type nil)
  (content-end nil) ; marker (insertion-type nil)
  (end nil)         ; marker (insertion-type nil)
  (text "")         ; string for 'text nodes
  (attrs (make-hash-table :test 'equal))
  (props (make-hash-table :test 'equal))
  (events nil)      ; alist of (event-name . options-alist)
  (keymap nil)      ; alist of (chord-string . event-name)
  (overlay nil)     ; optional overlay (for hidden/invisible)
  (placeholder-overlay nil) ; optional overlay for inline field placeholder
  (detached-p t))

(cl-defstruct (effect-ui-mount
               (:constructor effect-ui-mount-create)
               (:copier nil))
  "Per-mount buffer DOM state stored in buffer-local `effect-ui-dom--mount'."
  id
  conn
  buffer
  surface
  (nodes (make-hash-table :test 'eql))
  root
  (last-seq 0)
  (last-point-node-id nil)
  (editable-count 0)
  (frame nil)
  (global-subs (make-hash-table :test 'equal))
  (global-chords nil)
  (claimed-chords (make-hash-table :test 'equal)))

(defvar-local effect-ui-dom--mount nil
  "Buffer-local `effect-ui-mount' struct for the current `effect-ui-mode' buffer.")

(defvar effect-ui-dom--in-commit nil
  "Dynamically bound to t while `effect-ui-dom-apply-commit' mutates a buffer.")

;; -----------------------------------------------------------------------------
;; Face & Property Conversion
;; -----------------------------------------------------------------------------

(defconst effect-ui-dom--face-attr-map
  '((inherit . :inherit)
    (foreground . :foreground)
    (background . :background)
    (weight . :weight)
    (slant . :slant)
    (underline . :underline)
    (strikeThrough . :strike-through)
    (overline . :overline)
    (inverseVideo . :inverse-video)
    (extend . :extend)
    (height . :height)
    (box . :box))
  "Mapping from camelCase wire face attributes to Emacs face plist keywords.")

(defun effect-ui-dom--convert-box (val)
  "Convert wire `:box' spec VAL to an Emacs face `:box' attribute."
  (cond
   ((eq val t) t)
   ((or (null val) (eq val :false)) nil)
   ((listp val)
    (let ((plist nil))
      (when-let* ((lw (alist-get 'lineWidth val)))
        (setq plist (plist-put plist :line-width
                               (if (listp lw) (cons (car lw) (cadr lw)) lw))))
      (when-let* ((color (alist-get 'color val)))
        (setq plist (plist-put plist :color color)))
      (when-let* ((style (alist-get 'style val)))
        (setq plist (plist-put plist :style (intern style))))
      plist))
   (t val)))

(defun effect-ui-dom--convert-face (spec)
  "Convert a wire face SPEC (string, alist, or list) into an Emacs face spec."
  (cond
   ((or (null spec) (eq spec :false)) nil)
   ((stringp spec) (intern spec))
   ((symbolp spec) spec)
   ((and (listp spec) (consp (car spec)) (symbolp (caar spec)))
    ;; Alist representing FaceAttrs
    (let ((plist nil))
      (dolist (pair spec)
        (let* ((key (car pair))
               (val (cdr pair))
               (kw (alist-get key effect-ui-dom--face-attr-map)))
          (when (and kw (not (null val)))
            (let ((converted
                   (cond
                    ((eq kw :inherit)
                     (if (listp val) (mapcar #'intern val) (intern val)))
                    ((memq kw '(:weight :slant))
                     (if (stringp val) (intern val) val))
                    ((eq kw :box)
                     (effect-ui-dom--convert-box val))
                    ((eq val :false) nil)
                    (t val))))
              (when (or converted (memq kw '(:underline :strike-through :overline :inverse-video :extend)))
                (setq plist (plist-put plist kw converted)))))))
      plist))
   ((listp spec)
    (delq nil (mapcar #'effect-ui-dom--convert-face spec)))
   (t nil)))

;; -----------------------------------------------------------------------------
;; Tree-Aware Marker Engine
;; -----------------------------------------------------------------------------

(defun effect-ui-dom--make-marker (pos)
  "Create a non-advancing marker at POS."
  (let ((m (copy-marker pos nil)))
    (set-marker-insertion-type m nil)
    m))

(defun effect-ui-dom--free-marker (m)
  "Detaches marker M from its buffer if non-nil."
  (when (markerp m)
    (set-marker m nil)))

(defun effect-ui-dom--node (mount id)
  "Look up node ID in MOUNT."
  (gethash id (effect-ui-mount-nodes mount)))

(defun effect-ui-dom--line-block-p (node)
  "Return non-nil if NODE owns a trailing newline between `content-end' and `end'."
  (and (eq (effect-ui-node-kind node) 'element)
       (memq (effect-ui-node-tag node) effect-ui-dom--line-block-tags)))

(defun effect-ui-dom--advance-marker-at (marker pos delta)
  "Advance MARKER by DELTA if it currently sits exactly at POS."
  (when (and (markerp marker) (= (marker-position marker) pos))
    (set-marker marker (+ pos delta))))

(defun effect-ui-dom--advance-subtree-at (mount node pos delta)
  "Advance markers in NODE's subtree that sit exactly at POS by DELTA."
  (when (and node
             (not (effect-ui-node-detached-p node))
             (markerp (effect-ui-node-start node))
             (= (marker-position (effect-ui-node-start node)) pos))
    (effect-ui-dom--advance-marker-at (effect-ui-node-start node) pos delta)
    (effect-ui-dom--advance-marker-at (effect-ui-node-content-end node) pos delta)
    (effect-ui-dom--advance-marker-at (effect-ui-node-end node) pos delta)
    (dolist (child-id (effect-ui-node-children node))
      (effect-ui-dom--advance-subtree-at mount (effect-ui-dom--node mount child-id) pos delta))))

(defun effect-ui-dom--shift-after (mount node pos delta include-self-content-end)
  "Advance markers belonging after POS in tree order by DELTA.
When INCLUDE-SELF-CONTENT-END is non-nil, also advance NODE's `content-end'
and `end' if they sit at POS.  When nil, advance only NODE's `end' (for a
node's own trailing newline) plus right siblings and ancestors."
  (when include-self-content-end
    (effect-ui-dom--advance-marker-at (effect-ui-node-content-end node) pos delta))
  (effect-ui-dom--advance-marker-at (effect-ui-node-end node) pos delta)
  (let ((cur node)
        (parent-id (effect-ui-node-parent node)))
    (while parent-id
      (let* ((parent (effect-ui-dom--node mount parent-id))
             (siblings (effect-ui-node-children parent))
             (tail (cdr (memq (effect-ui-node-id cur) siblings))))
        (dolist (sib-id tail)
          (effect-ui-dom--advance-subtree-at mount (effect-ui-dom--node mount sib-id) pos delta))
        (effect-ui-dom--advance-marker-at (effect-ui-node-content-end parent) pos delta)
        (effect-ui-dom--advance-marker-at (effect-ui-node-end parent) pos delta)
        (setq cur parent
              parent-id (effect-ui-node-parent parent))))))

(defun effect-ui-dom--insert-into-leaf (mount node str)
  "Insert STR into attached leaf NODE at its `content-end', updating markers."
  (let ((len (length str)))
    (when (> len 0)
      (let ((pos (marker-position (effect-ui-node-content-end node))))
        (goto-char pos)
        (insert str)
        (effect-ui-dom--shift-after mount node pos len t)))))

(defun effect-ui-dom--insert-trailing-newline (mount node)
  "Insert NODE's own trailing newline between `content-end' and `end'."
  (let ((pos (marker-position (effect-ui-node-content-end node))))
    (goto-char pos)
    (insert "\n")
    (effect-ui-dom--shift-after mount node pos 1 nil)))

(defun effect-ui-dom--list-insert-before (lst item ref)
  "Return LST with ITEM inserted immediately before REF (or appended if REF is nil)."
  (if (null ref)
      (append lst (list item))
    (let ((out nil)
          (inserted nil))
      (dolist (el lst)
        (when (and (not inserted) (eql el ref))
          (push item out)
          (setq inserted t))
        (push el out))
      (unless inserted
        (push item out))
      (nreverse out))))

(defun effect-ui-dom--editable-node-p (node)
  "Return non-nil if NODE is an inline editable `input' or `textarea'."
  (and node
       (eq (effect-ui-node-kind node) 'element)
       (memq (effect-ui-node-tag node) '(input textarea))))

(defun effect-ui-dom--sync-buffer-read-only (mount)
  "Keep buffer read-only unless MOUNT has at least one attached editable field."
  (setq-local buffer-read-only (<= (effect-ui-mount-editable-count mount) 0)))

(defun effect-ui-dom--detach-markers-recursive (mount node)
  "Free markers and overlays on NODE and all its descendants, marking detached."
  (when (and (not (effect-ui-node-detached-p node))
             (effect-ui-dom--editable-node-p node))
    (cl-decf (effect-ui-mount-editable-count mount))
    (effect-ui-dom--sync-buffer-read-only mount))
  (effect-ui-dom--free-marker (effect-ui-node-start node))
  (effect-ui-dom--free-marker (effect-ui-node-content-end node))
  (effect-ui-dom--free-marker (effect-ui-node-end node))
  (setf (effect-ui-node-start node) nil
        (effect-ui-node-content-end node) nil
        (effect-ui-node-end node) nil
        (effect-ui-node-detached-p node) t)
  (when-let* ((ov (effect-ui-node-overlay node)))
    (delete-overlay ov)
    (setf (effect-ui-node-overlay node) nil))
  (when-let* ((pov (effect-ui-node-placeholder-overlay node)))
    (delete-overlay pov)
    (setf (effect-ui-node-placeholder-overlay node) nil))
  (dolist (child-id (effect-ui-node-children node))
    (when-let* ((child (effect-ui-dom--node mount child-id)))
      (effect-ui-dom--detach-markers-recursive mount child))))

(defun effect-ui-dom--detach-node (mount node)
  "Detach NODE from its parent and delete its buffer region if attached."
  (when-let* ((parent-id (effect-ui-node-parent node))
              (parent (effect-ui-dom--node mount parent-id)))
    (setf (effect-ui-node-children parent)
          (delq (effect-ui-node-id node) (effect-ui-node-children parent)))
    (setf (effect-ui-node-parent node) nil))
  (unless (effect-ui-node-detached-p node)
    (let ((s (marker-position (effect-ui-node-start node)))
          (e (marker-position (effect-ui-node-end node))))
      (when (< s e)
        (delete-region s e)))
    (effect-ui-dom--detach-markers-recursive mount node)))

(defun effect-ui-dom--chrome-ancestor-p (mount node)
  "Return non-nil if NODE or any ancestor is a buffer chrome tag."
  (let ((found nil)
        (cur node))
    (while (and cur (not found))
      (when (effect-ui-layout-chrome-tag-p (effect-ui-node-tag cur))
        (setq found t))
      (setq cur (when-let* ((pid (effect-ui-node-parent cur)))
                  (effect-ui-dom--node mount pid))))
    found))

(defun effect-ui-dom--void-text (node)
  "Return the rendered text string for a void leaf NODE, or nil."
  (pcase (effect-ui-node-tag node)
    ('br "\n")
    ('separator
     (let ((ch (or (gethash "char" (effect-ui-node-props node)) "─")))
       (make-string 40 (string-to-char ch))))
    ('spacer
     (effect-ui-layout-spacer-string (gethash "align" (effect-ui-node-props node))))
    ('code
     (effect-ui-layout-fontify
      (gethash "content" (effect-ui-node-props node))
      (gethash "language" (effect-ui-node-props node))))
    ('diff
     (effect-ui-layout-fontify
      (gethash "content" (effect-ui-node-props node))
      "diff"))
    ((or 'input 'textarea)
     (let ((val (or (gethash "value" (effect-ui-node-props node)) "")))
       (concat (if (stringp val) val (format "%s" val)) " ")))
    (_ nil)))

(defun effect-ui-dom--compose-faces (mount node)
  "Collect effective Emacs face list for NODE walking up its ancestor chain."
  (let ((faces nil)
        (cur node))
    (while cur
      (let* ((prop-face (effect-ui-dom--convert-face
                         (gethash "face" (effect-ui-node-props cur))))
             (default-face (alist-get (effect-ui-node-tag cur)
                                      effect-ui-dom--tag-default-faces)))
        (when prop-face
          (if (and (listp prop-face) (not (keywordp (car prop-face))))
              (setq faces (append faces prop-face))
            (setq faces (append faces (list prop-face)))))
        (when default-face
          (setq faces (append faces (list default-face)))))
      (setq cur (when-let* ((pid (effect-ui-node-parent cur)))
                  (effect-ui-dom--node mount pid))))
    (cond
     ((null faces) nil)
     ((= (length faces) 1) (car faces))
     (t faces))))

(defun effect-ui-dom--compose-indent (mount node)
  "Compute total indentation columns for NODE across its ancestor chain."
  (let ((total 0)
        (cur node))
    (while cur
      (let ((ind (gethash "indent" (effect-ui-node-props cur))))
        (when (numberp ind)
          (setq total (+ total ind))))
      (setq cur (when-let* ((pid (effect-ui-node-parent cur)))
                  (effect-ui-dom--node mount pid))))
    total))

(defun effect-ui-dom--has-press-ancestor-p (mount node)
  "Return non-nil if NODE or any ancestor listens to `press'."
  (let ((found nil)
        (cur node))
    (while (and cur (not found))
      (when (assoc "press" (effect-ui-node-events cur))
        (setq found t))
      (setq cur (when-let* ((pid (effect-ui-node-parent cur)))
                  (effect-ui-dom--node mount pid))))
    found))

(defun effect-ui-dom--apply-props-recursive (mount node)
  "Apply text properties and overlays for attached NODE and its descendants."
  (when (and node (not (effect-ui-node-detached-p node)))
    (let* ((s (marker-position (effect-ui-node-start node)))
           (ce (marker-position (effect-ui-node-content-end node)))
           (e (marker-position (effect-ui-node-end node)))
           (hidden (let ((h (gethash "hidden" (effect-ui-node-props node))))
                     (and h (not (eq h :false))))))
      ;; Manage hidden overlay on whole node span [s, e]
      (cond
       (hidden
        (let ((ov (or (effect-ui-node-overlay node)
                      (let ((new-ov (make-overlay s e)))
                        (setf (effect-ui-node-overlay node) new-ov)
                        new-ov))))
          (move-overlay ov s e)
          (overlay-put ov 'invisible t)))
       ((effect-ui-node-overlay node)
        (delete-overlay (effect-ui-node-overlay node))
        (setf (effect-ui-node-overlay node) nil)))
      ;; Apply properties on leaf spans (text or void); container nodes recurse
      ;; so innermost node's id and composed faces always win.
      (cond
       ((effect-ui-dom--editable-node-p node)
        (when (fboundp 'effect-ui-input-style-field)
          (effect-ui-input-style-field mount node)))
       ((or (eq (effect-ui-node-kind node) 'text)
            (null (effect-ui-node-children node)))
        (when (< s ce)
          (let* ((face (effect-ui-dom--compose-faces mount node))
                 (preserve-font-lock (memq (effect-ui-node-tag node) '(code diff)))
                 (indent (effect-ui-dom--compose-indent mount node))
                 (help (gethash "helpEcho" (effect-ui-node-props node)))
                 (pressable (effect-ui-dom--has-press-ancestor-p mount node)))
            (put-text-property s ce 'effect-ui-node-id (effect-ui-node-id node))
            (put-text-property s ce 'read-only t)
            (unless preserve-font-lock
              (if face
                  (put-text-property s ce 'face face)
                (remove-text-properties s ce '(face nil))))
            (if (> indent 0)
                (let ((prefix (make-string indent ?\s)))
                  (put-text-property s ce 'line-prefix prefix)
                  (put-text-property s ce 'wrap-prefix prefix))
              (remove-text-properties s ce '(line-prefix nil wrap-prefix nil)))
            (if help
                (put-text-property s ce 'help-echo help)
              (remove-text-properties s ce '(help-echo nil)))
            (if pressable
                (put-text-property s ce 'mouse-face 'region)
              (remove-text-properties s ce '(mouse-face nil))))))
       (t
        ;; Recurse into children; also stamp node-id on any trailing newline
        (dolist (child-id (effect-ui-node-children node))
          (effect-ui-dom--apply-props-recursive mount (effect-ui-dom--node mount child-id)))))
      (when (< ce e)
        (put-text-property ce e 'effect-ui-node-id (effect-ui-node-id node))
        (put-text-property ce e 'read-only t)))))

(defun effect-ui-dom--materialize-subtree (mount node pos)
  "Attach NODE and its existing children into the buffer at POS.
Assumes NODE is already linked into its parent's `children' list."
  (setf (effect-ui-node-start node) (effect-ui-dom--make-marker pos)
        (effect-ui-node-content-end node) (effect-ui-dom--make-marker pos)
        (effect-ui-node-end node) (effect-ui-dom--make-marker pos)
        (effect-ui-node-detached-p node) nil)
  (when (effect-ui-dom--editable-node-p node)
    (cl-incf (effect-ui-mount-editable-count mount))
    (effect-ui-dom--sync-buffer-read-only mount))
  ;; Own trailing newline for line-block tags before attaching children
  ;; (so children insert at `content-end', strictly before the trailing `\n')
  (when (effect-ui-dom--line-block-p node)
    (effect-ui-dom--insert-trailing-newline mount node))
  (cond
   ((eq (effect-ui-node-kind node) 'text)
    (effect-ui-dom--insert-into-leaf mount node (effect-ui-node-text node)))
   ((effect-ui-dom--void-text node)
    (effect-ui-dom--insert-into-leaf mount node (effect-ui-dom--void-text node)))
   (t
    ;; Materialize any non-chrome children that were added while detached
    (dolist (child-id (effect-ui-node-children node))
      (let ((child (effect-ui-dom--node mount child-id)))
        (when (and child (not (effect-ui-layout-chrome-tag-p (effect-ui-node-tag child))))
          (effect-ui-dom--materialize-subtree
           mount child (marker-position (effect-ui-node-content-end node))))))))
  (effect-ui-dom--apply-props-recursive mount node))

;; -----------------------------------------------------------------------------
;; Claimed Keymap & Interactive Event Dispatch
;; -----------------------------------------------------------------------------

(defun effect-ui-dom--rebuild-active-keymap (mount)
  "Rebuild buffer-local `effect-ui-active-keymap' from all claimed events/chords."
  (let ((map (make-sparse-keymap)))
    (set-keymap-parent map effect-ui-mode-map)
    ;; Always bind RET, TAB, and mouse-1 through the unified dispatcher so
    ;; `press' / `toggle' handlers work immediately when present at point.
    (keymap-set map "RET" #'effect-ui-dispatch-key)
    (keymap-set map "TAB" #'effect-ui-dispatch-key)
    (keymap-set map "C-c C-c" #'effect-ui-dispatch-key)
    (keymap-set map "<mouse-1>" #'effect-ui-dispatch-mouse)
    (maphash
     (lambda (chord count)
       (when (> count 0)
         (keymap-set map chord #'effect-ui-dispatch-key)))
     (effect-ui-mount-claimed-chords mount))
    (dolist (chord (effect-ui-mount-global-chords mount))
      (keymap-set map chord #'effect-ui-dispatch-key))
    (setq-local effect-ui-active-keymap map)
    (use-local-map map)))

(defun effect-ui-dom--update-claimed-chords (mount old-keymap new-keymap)
  "Refcount chord changes between OLD-KEYMAP and NEW-KEYMAP in MOUNT."
  (let ((table (effect-ui-mount-claimed-chords mount))
        (changed nil))
    (dolist (pair old-keymap)
      (let* ((chord (car pair))
             (next (1- (gethash chord table 0))))
        (if (<= next 0)
            (remhash chord table)
          (puthash chord next table))
        (setq changed t)))
    (dolist (pair new-keymap)
      (let* ((chord (car pair))
             (next (1+ (gethash chord table 0))))
        (puthash chord next table)
        (setq changed t)))
    (when changed
      (effect-ui-dom--rebuild-active-keymap mount))))

(defun effect-ui-dom--find-handler-ancestor (mount start-node-id event-names)
  "Walk from START-NODE-ID up ancestors, returning (NODE-ID . EVENT-NAME) for
the innermost node claiming any name in EVENT-NAMES, or nil."
  (let ((cur (and start-node-id (effect-ui-dom--node mount start-node-id)))
        (result nil))
    (while (and cur (not result))
      (let ((evts (effect-ui-node-events cur))
            (kmap (effect-ui-node-keymap cur)))
        (cl-loop for name in event-names
                 when (or (assoc name evts)
                          (cl-some (lambda (pair) (equal (cdr pair) name)) kmap))
                 do (setq result (cons (effect-ui-node-id cur) name))
                 and return nil))
      (setq cur (when-let* ((pid (effect-ui-node-parent cur)))
                  (effect-ui-dom--node mount pid))))
    result))

(defun effect-ui-dom-trigger-at-point (&optional key-desc source)
  "Dispatch KEY-DESC (default \"RET\") at current `point' in an `effect-ui' buffer.
Returns non-nil if an event was emitted over the connection."
  (when-let* ((mount effect-ui-dom--mount))
    (let* ((key (or key-desc "RET"))
           (src (or source "keyboard"))
           (pos (point))
           (node-id (or (get-text-property pos 'effect-ui-node-id)
                        (and (> pos (point-min))
                             (get-text-property (1- pos) 'effect-ui-node-id))))
           (candidates
            (cond
             ((equal key "RET") (list "key:RET" "press"))
             ((equal key "TAB") (list "key:TAB" "toggle"))
             ((equal key "mouse-1") (list "press" "toggle"))
             (t (list (concat "key:" key)))))
           (match (effect-ui-dom--find-handler-ancestor mount node-id candidates)))
      (cond
       (match
        (let* ((target-id (car match))
               (event-name (cdr match))
               (payload
                (if (equal event-name "toggle")
                    `((source . ,src)
                      (point . ,pos))
                  `((source . ,src)
                    (key . ,key)
                    (point . ,pos)
                    (prefixArg . ,(if (numberp current-prefix-arg)
                                      current-prefix-arg
                                    :null))))))
          (effect-ui-protocol-send
           (effect-ui-mount-conn mount)
           `((op . "event")
             (mountId . ,(effect-ui-mount-id mount))
             (nodeId . ,target-id)
             (event . ,event-name)
             (payload . ,payload)))
          t))
       ((and (gethash "key" (effect-ui-mount-global-subs mount))
             (or (null (effect-ui-mount-global-chords mount))
                 (member key (effect-ui-mount-global-chords mount))))
        (effect-ui-protocol-send
         (effect-ui-mount-conn mount)
         `((op . "globalEvent")
           (mountId . ,(effect-ui-mount-id mount))
           (event . "key")
           (payload . ((key . ,key)
                       (point . ,pos)
                       (prefixArg . ,(if (numberp current-prefix-arg)
                                         current-prefix-arg
                                       :null))))))
        t)
       (t nil)))))

(defun effect-ui-dispatch-key ()
  "Single interactive command dispatching claimed component key bindings."
  (interactive)
  (let* ((vec (this-command-keys-vector))
         (key (key-description vec))
         (in-editable (and (fboundp 'effect-ui-editable-at-point-p)
                           (effect-ui-editable-at-point-p))))
    (cond
     ;; Inside an inline editable field: let typing/newline work naturally,
     ;; while RET submits single-line `input' and C-c C-c submits `textarea'.
     (in-editable
      (let* ((mount effect-ui-dom--mount)
             (node (and mount (fboundp 'effect-ui-input-find-editable-node)
                        (effect-ui-input-find-editable-node mount (point)))))
        (cond
         ((and (equal key "RET") node (eq (effect-ui-node-tag node) 'input))
          (effect-ui-input-submit-at-point))
         ((and (equal key "C-c C-c") node (eq (effect-ui-node-tag node) 'textarea))
          (effect-ui-input-submit-at-point))
         ((and (equal key "RET") node (eq (effect-ui-node-tag node) 'textarea))
          (newline))
         ((member key '("TAB" "<tab>"))
          (effect-ui-next-interactive))
         ((member key '("<backtab>" "S-TAB"))
          (effect-ui-prev-interactive))
         ((and (= (length vec) 1) (characterp (aref vec 0))
               (>= (aref vec 0) 32) (/= (aref vec 0) 127))
          (call-interactively #'self-insert-command))
         (t
          (effect-ui-dom-trigger-at-point key "keyboard")))))
     ((effect-ui-dom-trigger-at-point key "keyboard")
      nil)
     (t
      ;; Fall back to mode-map / global binding when no node at point claims this key.
      (let* ((effect-ui-active-keymap nil)
             (fallback (or (and (boundp 'effect-ui-mode-map)
                                (let ((cmd (lookup-key effect-ui-mode-map vec)))
                                  (and (commandp cmd) cmd)))
                           (key-binding vec t))))
        (when (and (commandp fallback)
                   (not (eq fallback #'effect-ui-dispatch-key)))
          (call-interactively fallback)))))))

(defun effect-ui-dom--interactive-node-p (node)
  "Return non-nil if NODE is an attached interactive widget (button, link, input, or key/press handler)."
  (and node
       (not (effect-ui-node-detached-p node))
       (eq (effect-ui-node-kind node) 'element)
       (not (effect-ui-layout-chrome-tag-p (effect-ui-node-tag node)))
       (or (memq (effect-ui-node-tag node) '(button link input textarea))
           (assoc "press" (effect-ui-node-events node))
           (assoc "toggle" (effect-ui-node-events node)))
       (let ((disabled (gethash "disabled" (effect-ui-node-props node)))
             (hidden (gethash "hidden" (effect-ui-node-props node))))
         (and (not (and disabled (not (eq disabled :false))))
              (not (and hidden (not (eq hidden :false))))))))

(defun effect-ui-dom--interactive-positions (mount)
  "Return a sorted, deduplicated list of buffer start positions for interactive nodes."
  (let ((positions nil))
    (maphash
     (lambda (_id node)
       (when (effect-ui-dom--interactive-node-p node)
         (let ((s (marker-position (effect-ui-node-start node)))
               (e (marker-position (effect-ui-node-end node))))
           (when (and s e (< s e))
             (push s positions)))))
     (effect-ui-mount-nodes mount))
    (cl-delete-duplicates (sort positions #'<))))

(defun effect-ui-next-interactive (&optional arg)
  "Move point forward to the next interactive `@effect/ui-emacs' widget (wraps around)."
  (interactive "p")
  (when-let* ((mount effect-ui-dom--mount)
              (positions (effect-ui-dom--interactive-positions mount)))
    (let* ((count (or arg 1))
           (cur (point))
           (target
            (if (>= count 0)
                (or (cl-find-if (lambda (p) (> p cur)) positions)
                    (car positions))
              (or (cl-find-if (lambda (p) (< p cur)) (reverse positions))
                  (car (last positions))))))
      (when target
        (goto-char target)))))

(defun effect-ui-prev-interactive (&optional arg)
  "Move point backward to the previous interactive `@effect/ui-emacs' widget."
  (interactive "p")
  (effect-ui-next-interactive (- (or arg 1))))

(defun effect-ui-dispatch-mouse (event)
  "Dispatch mouse click EVENT to the innermost press/toggle node at click point."
  (interactive "e")
  (mouse-set-point event)
  (effect-ui-dom-trigger-at-point "mouse-1" "mouse"))

;; -----------------------------------------------------------------------------
;; Mutation Op Execution & Atomic Commit
;; -----------------------------------------------------------------------------

(defun effect-ui-dom--apply-op (mount op)
  "Apply a single decoded mutation OP list to MOUNT inside an active buffer."
  (let ((kind (car op)))
    (pcase kind
      ("createEl"
       (let* ((id (nth 1 op))
              (tag (intern (nth 2 op)))
              (node (effect-ui-node-create :id id :kind 'element :tag tag)))
         (puthash id node (effect-ui-mount-nodes mount))))

      ("createText"
       (let* ((id (nth 1 op))
              (text (nth 2 op))
              (node (effect-ui-node-create :id id :kind 'text :tag 'text-node :text text)))
         (puthash id node (effect-ui-mount-nodes mount))))

      ("createContainer"
       (let* ((id (nth 1 op))
              (node (effect-ui-node-create :id id :kind 'container :tag 'container)))
         (puthash id node (effect-ui-mount-nodes mount))))

      ("setText"
       (let* ((id (nth 1 op))
              (new-text (nth 2 op))
              (node (effect-ui-dom--node mount id)))
         (when node
           (setf (effect-ui-node-text node) new-text)
           (unless (effect-ui-node-detached-p node)
             (let ((s (marker-position (effect-ui-node-start node)))
                   (e (marker-position (effect-ui-node-end node))))
               (when (< s e)
                 (delete-region s e))
               (effect-ui-dom--insert-into-leaf mount node new-text)
               (effect-ui-dom--apply-props-recursive mount node))))))

      ("setAttr"
       (let* ((id (nth 1 op))
              (name (nth 2 op))
              (val (nth 3 op))
              (node (effect-ui-dom--node mount id)))
         (when node
           (if (null val)
               (remhash name (effect-ui-node-attrs node))
             (puthash name val (effect-ui-node-attrs node))))))

      ("setProp"
       (let* ((id (nth 1 op))
              (name (nth 2 op))
              (val (nth 3 op))
              (node (effect-ui-dom--node mount id)))
         (when node
           (if (null val)
               (remhash name (effect-ui-node-props node))
             (puthash name val (effect-ui-node-props node)))
           (unless (effect-ui-node-detached-p node)
             (cond
              ((and (effect-ui-dom--editable-node-p node) (equal name "value"))
               (let* ((next-val (if (stringp val) val (if (null val) "" (format "%s" val))))
                      (cur-val (and (fboundp 'effect-ui-input-field-value)
                                    (effect-ui-input-field-value node))))
                 (unless (equal cur-val next-val)
                   (let ((s (marker-position (effect-ui-node-start node)))
                         (ce (marker-position (effect-ui-node-content-end node))))
                     ;; Replace [s, ce) with next-val + sentinel space
                     (when (< s ce) (delete-region s ce))
                     (effect-ui-dom--insert-into-leaf mount node (concat next-val " "))
                     (effect-ui-dom--apply-props-recursive mount node)))))
              ((or (and (eq (effect-ui-node-tag node) 'separator) (equal name "char"))
                   (and (eq (effect-ui-node-tag node) 'spacer) (equal name "align"))
                   (and (memq (effect-ui-node-tag node) '(code diff))
                        (member name '("content" "language"))))
               (let ((s (marker-position (effect-ui-node-start node)))
                     (ce (marker-position (effect-ui-node-content-end node))))
                 (when (< s ce) (delete-region s ce))
                 (effect-ui-dom--insert-into-leaf mount node (effect-ui-dom--void-text node))
                 (effect-ui-dom--apply-props-recursive mount node)))
              (t
               ;; Property-only fast path: restyle in place without mutating text
               (effect-ui-dom--apply-props-recursive mount node)))))))

      ("insertBefore"
       (let* ((parent-id (nth 1 op))
              (node-id (nth 2 op))
              (ref-id (nth 3 op))
              (parent (effect-ui-dom--node mount parent-id))
              (node (effect-ui-dom--node mount node-id))
              (ref (and ref-id (effect-ui-dom--node mount ref-id))))
         (when (and parent node)
           ;; Detach from any previous parent / buffer span first
           (when (or (effect-ui-node-parent node) (not (effect-ui-node-detached-p node)))
             (effect-ui-dom--detach-node mount node))
           ;; Link into parent's children list
           (setf (effect-ui-node-parent node) parent-id)
           (setf (effect-ui-node-children parent)
                 (effect-ui-dom--list-insert-before
                  (effect-ui-node-children parent) node-id ref-id))
           ;; Materialize into buffer only if parent is live and not chrome
           (when (and (not (eq (effect-ui-node-kind parent) 'container))
                      (not (effect-ui-node-detached-p parent))
                      (not (effect-ui-dom--chrome-ancestor-p mount node)))
             (let ((pos (if (and ref (not (effect-ui-node-detached-p ref)))
                            (marker-position (effect-ui-node-start ref))
                          (marker-position (effect-ui-node-content-end parent)))))
               (effect-ui-dom--materialize-subtree mount node pos))))))

      ("remove"
       (let* ((id (nth 1 op))
              (node (effect-ui-dom--node mount id)))
         (when node
           (effect-ui-dom--update-claimed-chords mount (effect-ui-node-keymap node) nil)
           (setf (effect-ui-node-keymap node) nil)
           (effect-ui-dom--detach-node mount node))))

      ("removeChildren"
       (let* ((parent-id (nth 1 op))
              (parent (effect-ui-dom--node mount parent-id)))
         (when parent
           (unless (effect-ui-node-detached-p parent)
             (let ((s (marker-position (effect-ui-node-start parent)))
                   (ce (marker-position (effect-ui-node-content-end parent))))
               (when (< s ce)
                 (delete-region s ce))))
           (dolist (child-id (effect-ui-node-children parent))
             (when-let* ((child (effect-ui-dom--node mount child-id)))
               (effect-ui-dom--update-claimed-chords mount (effect-ui-node-keymap child) nil)
               (setf (effect-ui-node-keymap child) nil
                     (effect-ui-node-parent child) nil)
               (effect-ui-dom--detach-markers-recursive mount child)))
           (setf (effect-ui-node-children parent) nil))))

      ("setEvents"
       (let* ((id (nth 1 op))
              (events-spec (nth 2 op))
              (keymap-spec (nth 3 op))
              (node (effect-ui-dom--node mount id)))
         (when node
           (let ((old-kmap (effect-ui-node-keymap node))
                 (new-evts (mapcar (lambda (p) (cons (symbol-name (car p)) (cdr p)))
                                   events-spec))
                 (new-kmap (mapcar (lambda (p) (cons (symbol-name (car p)) (cdr p)))
                                   keymap-spec)))
             (setf (effect-ui-node-events node) new-evts
                   (effect-ui-node-keymap node) new-kmap)
             (effect-ui-dom--update-claimed-chords mount old-kmap new-kmap)
             (unless (effect-ui-node-detached-p node)
               (effect-ui-dom--apply-props-recursive mount node))))))

      ("setHead"
       (let* ((head (nth 1 op))
              (title (alist-get 'title head)))
         (when (and (stringp title) (> (length title) 0))
           (rename-buffer title t)))))))

(defun effect-ui-dom--snapshot-point (mount)
  "Return (ANCHOR-NODE-ID . OFFSET) for `point' before a commit transaction."
  (let* ((pos (point))
         (nid (or (get-text-property pos 'effect-ui-node-id)
                  (and (> pos (point-min))
                       (get-text-property (1- pos) 'effect-ui-node-id))))
         (node (and nid (effect-ui-dom--node mount nid))))
    (when (and node (not (effect-ui-node-detached-p node)))
      (cons nid (max 0 (- pos (marker-position (effect-ui-node-start node))))))))

(defun effect-ui-dom--restore-point (mount snapshot)
  "Restore `point' in MOUNT from SNAPSHOT (ANCHOR-NODE-ID . OFFSET)."
  (when snapshot
    (let* ((nid (car snapshot))
           (offset (cdr snapshot))
           (node (effect-ui-dom--node mount nid)))
      (when (and node (not (effect-ui-node-detached-p node)))
        (let* ((s (marker-position (effect-ui-node-start node)))
               (e (marker-position (effect-ui-node-end node)))
               (target (min (+ s offset) (max s (1- e)))))
          (goto-char (max (point-min) (min target (point-max)))))))))

(defun effect-ui-dom-apply-commit (mount ops &optional seq)
  "Apply a batch of mutation OPS to MOUNT inside one `inhibit-read-only' tx."
  (with-current-buffer (effect-ui-mount-buffer mount)
    (let* ((effect-ui-dom--in-commit t)
           (inhibit-read-only t)
           (inhibit-modification-hooks t)
           (was-empty (= (point-min) (point-max)))
           (pt-snap (unless was-empty (effect-ui-dom--snapshot-point mount)))
           (win-snaps
            (mapcar (lambda (w)
                      (with-selected-window w
                        (cons w (save-excursion
                                  (goto-char (window-start w))
                                  (effect-ui-dom--snapshot-point mount)))))
                    (get-buffer-window-list (current-buffer) nil t))))
      (dolist (op ops)
        (effect-ui-dom--apply-op mount op))
      ;; Re-apply `rear-nonsticky' immediately before every attached editable
      ;; field so preceding sibling `setText' / `insertBefore' ops never block
      ;; typing at the start of an `input' or `textarea'.
      (maphash
       (lambda (_id node)
         (when (and (not (effect-ui-node-detached-p node))
                    (memq (effect-ui-node-tag node) '(input textarea)))
           (let ((s (marker-position (effect-ui-node-start node))))
             (when (> s (point-min))
               (put-text-property (1- s) s 'rear-nonsticky '(read-only))))))
       (effect-ui-mount-nodes mount))
      (when seq
        (setf (effect-ui-mount-last-seq mount) seq))
      (effect-ui-layout-sync-chrome mount)
      (if was-empty
          (goto-char (point-min))
        (effect-ui-dom--restore-point mount pt-snap))
      (dolist (ws win-snaps)
        (let ((w (car ws))
              (snap (cdr ws)))
          (when (and (window-live-p w) snap)
            (save-excursion
              (effect-ui-dom--restore-point mount snap)
              (set-window-start w (point) t))))))))

;; -----------------------------------------------------------------------------
;; Global Subscription Hooks (resize, themeChange, bufferKill)
;; -----------------------------------------------------------------------------

(defvar effect-ui-dom--all-mounts nil
  "List of currently active `effect-ui-mount' instances for theme change dispatch.")

(defun effect-ui-dom--emit-global (mount event payload)
  "Emit a `globalEvent' frame for EVENT on MOUNT if subscribed."
  (when (gethash event (effect-ui-mount-global-subs mount))
    (effect-ui-protocol-send
     (effect-ui-mount-conn mount)
     `((op . "globalEvent")
       (mountId . ,(effect-ui-mount-id mount))
       (event . ,event)
       (payload . ,payload)))))

(defun effect-ui-dom--on-buffer-kill ()
  "Buffer-local `kill-buffer-hook' emitting `bufferKill' when subscribed."
  (when-let* ((mount effect-ui-dom--mount))
    (ignore-errors
      (effect-ui-dom--emit-global mount "bufferKill" nil))))

(defun effect-ui-dom--on-window-resize (win)
  "Window size change hook emitting `resize' for mounted `effect-ui' buffers."
  (when (window-live-p win)
    (with-current-buffer (window-buffer win)
      (when-let* ((mount effect-ui-dom--mount))
        (effect-ui-dom--emit-global
         mount "resize"
         `((cols . ,(window-body-width win))
           (rows . ,(window-body-height win))
           (pixelWidth . ,(window-body-width win t))
           (pixelHeight . ,(window-body-height win t))))))))

(defun effect-ui-dom--face-hex (face attr)
  "Return hex color string for FACE's ATTR (:foreground or :background), or :null."
  (let ((val (and (facep face) (face-attribute face attr nil t))))
    (if (and (stringp val) (not (member val '("unspecified-fg" "unspecified-bg"))))
        (if (string-prefix-p "#" val)
            val
          (if-let* ((rgb (color-values val)))
              (format "#%02x%02x%02x"
                      (/ (nth 0 rgb) 256)
                      (/ (nth 1 rgb) 256)
                      (/ (nth 2 rgb) 256))
            :null))
      :null)))

(defun effect-ui-dom--theme-palette ()
  "Return an alist of resolved hex colors from the active Emacs theme."
  `((bg . ,(effect-ui-dom--face-hex 'default :background))
    (fg . ,(effect-ui-dom--face-hex 'default :foreground))
    (bgAlt . ,(effect-ui-dom--face-hex 'mode-line :background))
    (bgElevated . ,(effect-ui-dom--face-hex 'hl-line :background))
    (bgActive . ,(effect-ui-dom--face-hex 'region :background))
    (border . ,(effect-ui-dom--face-hex 'vertical-border :foreground))
    (fgMuted . ,(effect-ui-dom--face-hex 'shadow :foreground))
    (accent . ,(effect-ui-dom--face-hex 'font-lock-type-face :foreground))
    (accentAlt . ,(effect-ui-dom--face-hex 'font-lock-builtin-face :foreground))
    (link . ,(effect-ui-dom--face-hex 'link :foreground))
    (purple . ,(effect-ui-dom--face-hex 'font-lock-constant-face :foreground))
    (success . ,(effect-ui-dom--face-hex 'success :foreground))
    (warning . ,(effect-ui-dom--face-hex 'warning :foreground))
    (error . ,(effect-ui-dom--face-hex 'error :foreground))
    (modeLineBg . ,(effect-ui-dom--face-hex 'mode-line :background))
    (modeLineFg . ,(effect-ui-dom--face-hex 'mode-line :foreground))))

(defun effect-ui-dom--emit-current-resize (mount)
  "Emit current viewport dimensions for MOUNT if subscribed to `resize'."
  (when (and mount (buffer-live-p (effect-ui-mount-buffer mount)))
    (let* ((buf (effect-ui-mount-buffer mount))
           (win (or (get-buffer-window buf 'visible)
                    (get-buffer-window buf t)
                    (selected-window)))
           (cols (if (and win (window-live-p win)) (window-body-width win) (frame-width)))
           (rows (if (and win (window-live-p win)) (window-body-height win) (frame-height)))
           (pw (and win (window-live-p win) (window-body-width win t)))
           (ph (and win (window-live-p win) (window-body-height win t))))
      (effect-ui-dom--emit-global
       mount "resize"
       `((cols . ,cols)
         (rows . ,rows)
         ,@(when pw `((pixelWidth . ,pw)))
         ,@(when ph `((pixelHeight . ,ph))))))))

(defun effect-ui-dom--emit-theme-now ()
  "Emit the current settled theme list and hex palette to subscribed mounts."
  (let ((themes (vconcat (mapcar #'symbol-name custom-enabled-themes)))
        (palette (effect-ui-dom--theme-palette)))
    (dolist (mount effect-ui-dom--all-mounts)
      (when (buffer-live-p (effect-ui-mount-buffer mount))
        (effect-ui-dom--emit-global
         mount "themeChange"
         `((themes . ,themes)
           (palette . ,palette)))))))

(defun effect-ui-dom--on-theme-change (&rest _args)
  "Notify mounted buffers subscribed to `themeChange' after theme faces settle."
  (if noninteractive
      (effect-ui-dom--emit-theme-now)
    (run-at-time 0 nil #'effect-ui-dom--emit-theme-now)))

;; -----------------------------------------------------------------------------
;; Mount / Unmount Protocol Handlers
;; -----------------------------------------------------------------------------

(defun effect-ui-dom-create-mount (conn mount-id surface)
  "Create and register a mounted buffer DOM for MOUNT-ID on CONN."
  (let* ((buf-name (or (alist-get 'name surface) "*Effect-UI*"))
         (buf (get-buffer-create buf-name))
         (root (effect-ui-node-create :id 0 :kind 'element :tag 'root :detached-p nil))
         (mount (effect-ui-mount-create
                 :id mount-id
                 :conn conn
                 :buffer buf
                 :surface surface
                 :root root)))
    (puthash 0 root (effect-ui-mount-nodes mount))
    (with-current-buffer buf
      (when-let* ((prev effect-ui-dom--mount))
        (setq effect-ui-dom--all-mounts (delq prev effect-ui-dom--all-mounts))
        (setq-local effect-ui-dom--mount nil))
      (let ((inhibit-read-only t)
            (inhibit-modification-hooks t)
            (effect-ui-dom--in-commit t))
        (remove-overlays (point-min) (point-max))
        (erase-buffer))
      (effect-ui-mode)
      (setq-local effect-ui-dom--mount mount)
      ;; Apply optional surface presentation polish (margins, line-spacing, hl-line, cursor).
      (when-let* ((lm (alist-get 'leftMargin surface)))
        (when (numberp lm) (setq-local left-margin-width lm)))
      (when-let* ((rm (alist-get 'rightMargin surface)))
        (when (numberp rm) (setq-local right-margin-width rm)))
      (when-let* ((ls (alist-get 'lineSpacing surface)))
        (when (numberp ls) (setq-local line-spacing ls)))
      (let ((tl (alist-get 'truncateLines surface)))
        (when (and tl (not (eq tl :false)))
          (setq-local truncate-lines t)))
      (when (eq (alist-get 'hlLine surface) :false)
        (when (bound-and-true-p hl-line-mode)
          (hl-line-mode -1))
        (setq-local global-hl-line-mode nil))
      (when (eq (alist-get 'lineNumbers surface) :false)
        (when (fboundp 'display-line-numbers-mode)
          (display-line-numbers-mode -1)))
      (let ((hc (alist-get 'hideCursor surface)))
        (when (and hc (not (eq hc :false)))
          (setq-local cursor-type nil)))
      (add-hook 'kill-buffer-hook #'effect-ui-dom--on-buffer-kill nil t)
      (add-hook 'window-size-change-functions #'effect-ui-dom--on-window-resize nil t)
      (setf (effect-ui-node-start root) (effect-ui-dom--make-marker (point-min))
            (effect-ui-node-content-end root) (effect-ui-dom--make-marker (point-min))
            (effect-ui-node-end root) (effect-ui-dom--make-marker (point-min)))
      (effect-ui-dom--rebuild-active-keymap mount))
    (puthash mount-id mount (effect-ui-connection-mounts conn))
    (push mount effect-ui-dom--all-mounts)
    (setf (effect-ui-mount-frame mount)
          (effect-ui-layout-display-surface mount))
    ;; Ensure margins take effect immediately on any window displaying BUF.
    (when (or (alist-get 'leftMargin surface) (alist-get 'rightMargin surface))
      (dolist (win (get-buffer-window-list buf nil t))
        (set-window-margins win
                            (with-current-buffer buf left-margin-width)
                            (with-current-buffer buf right-margin-width))))
    mount))

(defun effect-ui-dom-unmount (conn mount-id &optional keep-buffer)
  "Tear down MOUNT-ID on CONN, optionally keeping its Emacs buffer."
  (when-let* ((mount (gethash mount-id (effect-ui-connection-mounts conn))))
    (remhash mount-id (effect-ui-connection-mounts conn))
    (setq effect-ui-dom--all-mounts (delq mount effect-ui-dom--all-mounts))
    (when-let* ((frame (effect-ui-mount-frame mount)))
      (when (frame-live-p frame)
        (delete-frame frame)))
    (let ((buf (effect-ui-mount-buffer mount)))
      (when (buffer-live-p buf)
        (with-current-buffer buf
          (setq-local effect-ui-dom--mount nil))
        (unless keep-buffer
          (kill-buffer buf))))))

(defun effect-ui-dom-handle-sub (mount event active spec)
  "Register or unregister global subscription EVENT on MOUNT."
  (let ((on (and active (not (eq active :false)))))
    (if on
        (puthash event t (effect-ui-mount-global-subs mount))
      (remhash event (effect-ui-mount-global-subs mount)))
    (when (equal event "key")
      (setf (effect-ui-mount-global-chords mount)
            (if on (alist-get 'chords spec) nil))
      (with-current-buffer (effect-ui-mount-buffer mount)
        (effect-ui-dom--rebuild-active-keymap mount)))
    (when (and on (equal event "resize"))
      (if (get-buffer-window (effect-ui-mount-buffer mount) 'visible)
          (effect-ui-dom--emit-current-resize mount)
        (run-at-time 0 nil #'effect-ui-dom--emit-current-resize mount)))
    (when (and on (equal event "themeChange"))
      (when (boundp 'enable-theme-functions)
        (add-hook 'enable-theme-functions #'effect-ui-dom--on-theme-change))
      (run-at-time
       0 nil
       (lambda (m)
         (when (buffer-live-p (effect-ui-mount-buffer m))
           (effect-ui-dom--emit-global
            m "themeChange"
            `((themes . ,(vconcat (mapcar #'symbol-name custom-enabled-themes)))
              (palette . ,(effect-ui-dom--theme-palette))))))
       mount))))

(defun effect-ui-dom-attach-handlers (conn)
  "Attach `mount', `unmount', `commit', and `sub' protocol handlers onto CONN."
  (effect-ui-protocol-register-handler
   conn "mount"
   (lambda (c msg)
     (effect-ui-dom-create-mount
      c
      (alist-get 'mountId msg)
      (alist-get 'surface msg))))
  (effect-ui-protocol-register-handler
   conn "unmount"
   (lambda (c msg)
     (effect-ui-dom-unmount
      c
      (alist-get 'mountId msg)
      (let ((kb (alist-get 'keepBuffer msg)))
        (and kb (not (eq kb :false)))))))
  (effect-ui-protocol-register-handler
   conn "commit"
   (lambda (c msg)
     (when-let* ((mount (gethash (alist-get 'mountId msg)
                                 (effect-ui-connection-mounts c))))
       (effect-ui-dom-apply-commit
        mount
        (alist-get 'ops msg)
        (alist-get 'seq msg)))))
  (effect-ui-protocol-register-handler
   conn "sub"
   (lambda (c msg)
     (when-let* ((mount (gethash (alist-get 'mountId msg)
                                 (effect-ui-connection-mounts c))))
       (effect-ui-dom-handle-sub
        mount
        (alist-get 'event msg)
        (alist-get 'active msg)
        (alist-get 'spec msg))))))

;; -----------------------------------------------------------------------------
;; Invariant Verification Helper (for ERT & debugging)
;; -----------------------------------------------------------------------------

(defun effect-ui-dom-check-invariants (mount)
  "Assert the strict marker-nesting invariant across MOUNT's live tree.
Signals an error if any invariant is violated; returns t otherwise."
  (with-current-buffer (effect-ui-mount-buffer mount)
    (cl-labels
        ((verify (node)
           (unless (effect-ui-node-detached-p node)
             (let ((s (marker-position (effect-ui-node-start node)))
                   (ce (marker-position (effect-ui-node-content-end node)))
                   (e (marker-position (effect-ui-node-end node))))
               (unless (and s ce e (<= s ce) (<= ce e))
                 (error "Node %s invalid markers: start=%s ce=%s end=%s"
                        (effect-ui-node-id node) s ce e))
               (let ((prev-end s))
                 (dolist (cid (effect-ui-node-children node))
                   (let ((child (effect-ui-dom--node mount cid)))
                     (unless (effect-ui-layout-chrome-tag-p (effect-ui-node-tag child))
                       (let ((cs (marker-position (effect-ui-node-start child)))
                             (ce2 (marker-position (effect-ui-node-end child))))
                         (unless (and (not (effect-ui-node-detached-p child))
                                      (<= prev-end cs)
                                      (<= ce2 ce))
                           (error "Child %s out of parent %s bounds: prev=%s cs=%s ce2=%s parent-ce=%s"
                                  cid (effect-ui-node-id node) prev-end cs ce2 ce))
                         (verify child)
                         (setq prev-end ce2))))))))))
      (verify (effect-ui-mount-root mount))
      t)))

(provide 'effect-ui-dom)
;;; effect-ui-dom.el ends here
