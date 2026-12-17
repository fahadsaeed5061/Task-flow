ALTER TABLE tasks
  ADD COLUMN start_date DATETIME NULL AFTER description,
  ADD COLUMN priority ENUM('low','medium','high') NOT NULL DEFAULT 'medium' AFTER deadline,
  MODIFY COLUMN status ENUM('pending','in_progress','completed') NULL DEFAULT 'pending';

UPDATE tasks
SET start_date = created_at
WHERE start_date IS NULL;

ALTER TABLE tasks
  MODIFY COLUMN start_date DATETIME NOT NULL;
