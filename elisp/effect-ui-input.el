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
(require 'effect-ui-protocol)
(require 'effect-ui-dom)

(defvar-local effect-ui-input--last-editable-node-id nil
  "Node ID of the editable field point was inside on the previous command.")

(defvar-local effect-ui-input--in-user-edit nil
  "Non-nil while applying `after-change-functions' cleanup inside an inline field.")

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

(defun effect-ui-input-sync-placeholder (node)
  "Update or clear the placeholder overlay on attached editable NODE."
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
          (progn
            (unless ov
              (setq ov (make-overlay (1- ce) ce))
              (setf (effect-ui-node-placeholder-overlay node) ov))
            (move-overlay ov (1- ce) ce)
            (overlay-put ov 'before-string
                         (propertize placeholder 'face 'shadow 'cursor t)))
        (when ov
          (delete-overlay ov)
          (setf (effect-ui-node-placeholder-overlay node) nil))))))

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
            (put-text-property s val-end 'read-only t)
          (remove-text-properties s val-end '(read-only nil))))
      ;; Sentinel char [val-end, ce): read-only without front-sticky so typing
      ;; at `val-end' inserts before it while C-d cannot destroy the field.
      (when (< val-end ce)
        (put-text-property val-end ce 'effect-ui-node-id nid)
        (put-text-property val-end ce 'effect-ui-editable (not disabled))
        (put-text-property val-end ce 'field nid)
        (put-text-property val-end ce 'face face)
        (put-text-property val-end ce 'read-only t)
        (remove-text-properties val-end ce '(front-sticky nil)))
      (effect-ui-input-sync-placeholder node))))

;; -----------------------------------------------------------------------------
;; Before/After Change Guards & Value Event Emission
;; -----------------------------------------------------------------------------

(defun effect-ui-input--before-change (beg end)
  "Guard user buffer edits so only non-disabled editable field spans can change."
  (when (and effect-ui-dom--mount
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
