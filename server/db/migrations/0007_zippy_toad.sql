CREATE TABLE `approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`item` text NOT NULL,
	`sent_on` text NOT NULL,
	`answer_due` text NOT NULL,
	`answered_on` text,
	`recorded_by` text NOT NULL,
	`recorded_at` text NOT NULL,
	`supersedes_id` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supersedes_id`) REFERENCES `approvals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `approvals_order` ON `approvals` (`order_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `approvals_superseded_once` ON `approvals` (`supersedes_id`);--> statement-breakpoint
ALTER TABLE `material_requirements` ADD `chosen_by` text DEFAULT 'factory' NOT NULL;