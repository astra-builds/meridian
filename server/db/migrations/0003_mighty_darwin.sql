DROP TABLE `risks`;--> statement-breakpoint
CREATE UNIQUE INDEX `material_events_superseded_once` ON `material_events` (`supersedes_id`);--> statement-breakpoint
ALTER TABLE `actions` DROP COLUMN `risk_id`;