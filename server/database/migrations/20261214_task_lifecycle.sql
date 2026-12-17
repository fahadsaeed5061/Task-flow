ALTER TABLE `tasks`
  ADD COLUMN `actual_started_at` DATETIME NULL DEFAULT NULL AFTER `start_date`;
