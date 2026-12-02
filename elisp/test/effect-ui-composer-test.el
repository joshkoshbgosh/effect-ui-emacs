;;; effect-ui-composer-test.el --- Sketch round trip -*- lexical-binding: t; -*-
(require 'ert)
(require 'cl-lib)
(require 'effect-ui-composer)

(defun effect-ui-composer-test--wait (predicate)
  (let ((end (+ (float-time) 8)))
    (while (and (not (funcall predicate)) (< (float-time) end))
      (accept-process-output nil 0.02))
    (should (funcall predicate))))

(ert-deftest effect-ui-composer-round-trip ()
  (let* ((dir (make-temp-file "composer-" t))
         (path (expand-file-name "sample.json" dir))
         (name "*Effect UI Composer*")
         (answers '("Today" "Start" "Resume if already clocked in"))
          (effect-ui-composer--connection nil)
          (choices '("h.heading" "h.button" "Navigate" "h.button" "Navigate")))
    (unwind-protect
        (cl-letf (((symbol-function 'read-string) (lambda (&rest _) (pop answers)))
                  ((symbol-function 'completing-read)
                   (lambda (_prompt candidates &rest _)
                     (let ((want (pop choices)))
                       (should want)
                       (should (test-completion want candidates))
                       want))))
          (effect-ui-composer path)
          (cl-labels ((shown (text)
                        (effect-ui-composer-test--wait
                         (lambda () (when-let* ((buf (get-buffer name)))
                                      (with-current-buffer buf (string-search text (buffer-string)))))))
                      (key (label chord)
                        (with-current-buffer name
                          (goto-char (point-min))
                          (search-forward label)
                          (backward-char)
                          (should (effect-ui-dom-trigger-at-point chord)))))
            ;; The initial native picker must appear without a key or click.
            (shown "Selected: Today")
            (key "Today" "a") (shown "Selected: Start")
            (key "[Start]" "C-x u") (shown "Undone")
            (with-current-buffer name (should-not (string-search "[Start]" (buffer-string))))
            (push "Start" answers)
             (key "Today" "a") (shown "Selected: Start")
            (key "Today" "mouse-1") (shown "Selected: Today")
            (key "[Start]" "mouse-1") (shown "Selected: Start")
            (key "Edit note" "mouse-1") (shown "Resume if already clocked in")
            (key "Place beside previous" "mouse-1") (shown "Today   [Start]")
            (key "[Save]" "mouse-1") (shown "Saved")
            (let* ((doc (with-temp-buffer (insert-file-contents path)
                                          (json-parse-buffer :object-type 'alist)))
                   (item (aref (alist-get 'items doc) 1)))
              (should (equal (alist-get 'placement item) "beside"))
              (should (equal (alist-get 'kind item) "button"))
              (should (equal (alist-get 'note item) "Resume if already clocked in")))
            (delete-process (effect-ui-connection-process effect-ui-composer--connection))
            (kill-buffer name)
            (effect-ui-composer path)
            (shown "Today   [Start]") (shown "Resume if already clocked in")))
      (when effect-ui-composer--connection
        (delete-process (effect-ui-connection-process effect-ui-composer--connection)))
      (when (get-buffer name) (kill-buffer name))
       (delete-directory dir t))))

(ert-deftest effect-ui-composer-agent-critique-and-live-reload ()
  (let* ((dir (make-temp-file "composer-loop-" t))
         (path (expand-file-name "proposal.json" dir))
         (name "*Effect UI Composer*")
         (effect-ui-composer--connection nil)
         (effect-ui-composer--current-file nil)
         (kill-ring nil)
         (answers '("Make this a single button" "Overall: calmer, fewer boxes")))
    (with-temp-file path
      (insert
       (json-serialize
        `((version . 1)
          (title . "Focus Shell")
          (summary . "First pass for calm morning start")
          (revision . 1)
          (items . [((id . "card-1")
                     (kind . "section")
                     (label . "Morning Card")
                     (placement . "below")
                     (note . "")
                     (children . [((id . "item-a") (kind . "text") (label . "Drink water") (placement . "below") (note . ""))
                                  ((id . "item-b") (kind . "button") (label . "Start timer") (placement . "below") (note . ""))]))
                    ((id . "item-noise")
                     (kind . "text")
                     (label . "Extra stats panel")
                     (placement . "below")
                     (note . ""))])))))
    (unwind-protect
        (cl-letf (((symbol-function 'read-string)
                   (lambda (&rest _)
                     (should answers)
                     (pop answers))))
          (effect-ui-composer-open-sketch path t)
          (cl-labels ((shown (text)
                        (effect-ui-composer-test--wait
                         (lambda () (when-let* ((buf (get-buffer name)))
                                      (with-current-buffer buf (string-search text (buffer-string)))))))
                      (key-on (label chord)
                        (with-current-buffer name
                          (goto-char (point-min))
                          (search-forward label)
                          (backward-char)
                          (should (effect-ui-dom-trigger-at-point chord)))))
            ;; Lands directly on the agent-drafted mockup (nested group + v1 header).
            (shown "Focus Shell")
            (shown "v1")
            (shown "┌─ Morning Card")
            (shown "Drink water")
            ;; Inline comment via `c'
            (key-on "Start timer" "c")
            (shown "Start timer — Make this a single button")
            ;; Mark item to cut via `x'
            (key-on "Extra stats panel" "x")
            (shown "[CUT]")
            ;; Reorder child up via `['
            (key-on "Start timer" "[")
            (effect-ui-composer-test--wait
             (lambda ()
               (with-current-buffer name
                 (let ((s (buffer-string)))
                   (< (string-search "[Start timer]" s)
                      (string-search "Drink water" s))))))
            ;; Delete + Undo via `D' and `C-x u'
            (key-on "Drink water" "D")
            (effect-ui-composer-test--wait
             (lambda () (with-current-buffer name (not (string-search "Drink water" (buffer-string))))))
            (key-on "Focus Shell" "C-x u")
            (shown "Drink water")
            ;; Overall screen feedback via `G'
            (key-on "Focus Shell" "G")
            (shown "Overall feedback: Overall: calmer, fewer boxes")
            ;; Save & copy structured feedback brief via `W'
            (key-on "Focus Shell" "W")
            (shown "Saved & copied feedback brief")
            (let ((brief (car kill-ring)))
              (should (stringp brief))
              (should (string-search "## Overall Feedback" brief))
              (should (string-search "Overall: calmer, fewer boxes" brief))
              (should (string-search "## Marked to Cut" brief))
              (should (string-search "Extra stats panel" brief))
              (should (string-search "## Item Comments" brief))
              (should (string-search "Make this a single button" brief)))
            ;; Agent writes v2 directly to disk -> live watcher auto-reloads in place!
            (with-temp-file path
              (insert
               (json-serialize
                `((version . 1)
                  (title . "Focus Shell")
                  (summary . "Iteration 2: cut stats panel, simplified action")
                  (revision . 2)
                  (items . [((id . "item-b") (kind . "button") (label . "One-tap Start") (placement . "below") (note . ""))])))))
            (shown "Synced v2 from disk")
            (shown "One-tap Start")
            (with-current-buffer name
              (should-not (string-search "Extra stats panel" (buffer-string))))))
      (when effect-ui-composer--connection
        (effect-ui-stop effect-ui-composer--connection))
      (when (get-buffer name) (kill-buffer name))
      (delete-directory dir t))))

(ert-deftest effect-ui-composer-open-sketch-rpc ()
  "Verify `composer/open-sketch' RPC lists sibling JSON sketches, handles cancel, and switches."
  (should (functionp (gethash "composer/open-sketch" effect-ui-commands--custom-handlers)))
  (let* ((dir (make-temp-file "composer-switch-" t))
         (alpha (expand-file-name "alpha.json" dir))
         (beta (expand-file-name "beta.json" dir))
         (notes (expand-file-name "notes.txt" dir))
         (subdir (expand-file-name "nested.json" dir))
         (sent '())
         (opened '())
         (seen-prompt nil)
         (seen-candidates nil)
         (conn (effect-ui-connection-create
                :send-fn (lambda (line) (push line sent))))
         (effect-ui-composer--current-file alpha))
    (effect-ui-commands-attach-handlers conn)
    (with-temp-file alpha (insert "{}"))
    (with-temp-file beta (insert "{}"))
    (with-temp-file notes (insert "ignore"))
    (make-directory subdir)
    (cl-labels ((get-msgs ()
                  (mapcar (lambda (l)
                            (effect-ui-protocol-decode (string-trim-right l "\n")))
                          (nreverse (copy-sequence sent))))
                (wait-for (pred)
                  (let ((end (+ (float-time) 2)))
                    (while (and (not (funcall pred)) (< (float-time) end))
                      (sleep-for 0.02))
                    (should (funcall pred)))))
      (unwind-protect
          (cl-letf (((symbol-function 'effect-ui-composer-open-sketch)
                     (lambda (file &optional force)
                       (push (list file force) opened))))
            ;; 1. Cancel via C-g (`quit') returns clean :false / cancelled result.
            (cl-letf (((symbol-function 'completing-read)
                       (lambda (prompt candidates &rest _)
                         (setq seen-prompt prompt
                               seen-candidates candidates)
                         (signal 'quit nil))))
              (effect-ui-protocol-feed
               conn
               (effect-ui-protocol-encode
                `((op . "cmd") (reqId . "open-1") (mountId . "composer")
                  (method . "composer/open-sketch") (args . ((currentPath . ,alpha))))))
              (wait-for (lambda () (= (length sent) 1))))
            (should (equal seen-prompt "Composer · Open sketch: "))
            (should (equal seen-candidates '("alpha.json" "beta.json" "<Browse…>")))
            (should (null opened))
            (let* ((msg (nth 0 (get-msgs)))
                   (val (alist-get 'value msg)))
              (should (equal (alist-get 'op msg) "cmdResult"))
              (should (equal (alist-get 'reqId msg) "open-1"))
              (should (eq (alist-get 'ok val) :false))
              (should (eq (alist-get 'cancelled val) t)))

            ;; 2. Selecting a sibling sketch resolves RPC cleanly and schedules switch.
            (cl-letf (((symbol-function 'completing-read)
                       (lambda (&rest _) "beta.json")))
              (effect-ui-protocol-feed
               conn
               (effect-ui-protocol-encode
                `((op . "cmd") (reqId . "open-2") (mountId . "composer")
                  (method . "composer/open-sketch") (args . ((currentPath . ,alpha))))))
              (wait-for (lambda () (and (= (length sent) 2) (= (length opened) 1)))))
            (let* ((msg (nth 1 (get-msgs)))
                   (val (alist-get 'value msg)))
              (should (equal (alist-get 'op msg) "cmdResult"))
              (should (equal (alist-get 'reqId msg) "open-2"))
              (should (eq (alist-get 'ok val) t))
              (should (equal (alist-get 'path val) beta)))
            (should (equal (car opened) (list beta t)))

            ;; 3. Choosing `<Browse…>' delegates to `read-file-name' and switches.
            (cl-letf (((symbol-function 'completing-read)
                       (lambda (&rest _) "<Browse…>"))
                      ((symbol-function 'read-file-name)
                       (lambda (&rest _) beta)))
              (effect-ui-protocol-feed
               conn
               (effect-ui-protocol-encode
                `((op . "cmd") (reqId . "open-3") (mountId . "composer")
                  (method . "composer/open-sketch") (args . ((currentPath . ,alpha))))))
              (wait-for (lambda () (and (= (length sent) 3) (= (length opened) 2)))))
            (let* ((msg (nth 2 (get-msgs)))
                   (val (alist-get 'value msg)))
              (should (equal (alist-get 'op msg) "cmdResult"))
              (should (equal (alist-get 'reqId msg) "open-3"))
              (should (eq (alist-get 'ok val) t))
              (should (equal (alist-get 'path val) beta)))
            (should (equal (car opened) (list beta t))))
        (delete-directory dir t)))))

(provide 'effect-ui-composer-test)
