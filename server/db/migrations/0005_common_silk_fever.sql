CREATE TABLE `departures` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`qty` integer NOT NULL,
	`mode` text NOT NULL,
	`date` text NOT NULL,
	`final` integer NOT NULL,
	`note` text,
	`recorded_by` text NOT NULL,
	`recorded_at` text NOT NULL,
	`supersedes_id` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supersedes_id`) REFERENCES `departures`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `departures_order` ON `departures` (`order_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `departures_superseded_once` ON `departures` (`supersedes_id`);--> statement-breakpoint
CREATE TABLE `holidays` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `holidays_date` ON `holidays` (`date`);--> statement-breakpoint
ALTER TABLE `shipments` ADD `mode` text DEFAULT 'sea' NOT NULL;--> statement-breakpoint
ALTER TABLE `shipments` ADD `rest_qty` integer;--> statement-breakpoint
ALTER TABLE `shipments` ADD `rest_by` text;--> statement-breakpoint
INSERT INTO `holidays` (`id`, `date`, `name`) VALUES ('holiday-victory', '2026-12-16', 'Victory Day');
