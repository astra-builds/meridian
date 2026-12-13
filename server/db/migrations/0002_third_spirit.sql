CREATE TABLE `conditions` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`kind` text NOT NULL,
	`state` text NOT NULL,
	`note` text,
	`recorded_by` text NOT NULL,
	`recorded_at` text NOT NULL,
	`supersedes_id` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supersedes_id`) REFERENCES `conditions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conditions_one_original` ON `conditions` (`order_id`,`kind`) WHERE supersedes_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `conditions_superseded_once` ON `conditions` (`supersedes_id`);--> statement-breakpoint
CREATE TABLE `dispatch_confirmations` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`colour` text NOT NULL,
	`qty` integer NOT NULL,
	`confirmed_by` text NOT NULL,
	`confirmed_at` text NOT NULL,
	`supersedes_id` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`confirmed_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supersedes_id`) REFERENCES `dispatch_confirmations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dispatch_one_original` ON `dispatch_confirmations` (`order_id`,`colour`) WHERE supersedes_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `dispatch_superseded_once` ON `dispatch_confirmations` (`supersedes_id`);--> statement-breakpoint
CREATE TABLE `figures` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`name` text NOT NULL,
	`colour` text DEFAULT '' NOT NULL,
	`value` real NOT NULL,
	`entered_by` text NOT NULL,
	`entered_at` text NOT NULL,
	`supersedes_id` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`entered_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supersedes_id`) REFERENCES `figures`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `figures_one_original` ON `figures` (`order_id`,`name`,`colour`) WHERE supersedes_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `figures_superseded_once` ON `figures` (`supersedes_id`);--> statement-breakpoint
CREATE TABLE `order_colours` (
	`order_id` text NOT NULL,
	`colour` text NOT NULL,
	`qty` integer NOT NULL,
	PRIMARY KEY(`order_id`, `colour`),
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_material_requirements` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`item` text NOT NULL,
	`colour` text,
	`unit` text NOT NULL,
	`required_qty` real,
	`need_by` text NOT NULL,
	`supplier_id` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_material_requirements`("id", "order_id", "item", "colour", "unit", "required_qty", "need_by", "supplier_id") SELECT "id", "order_id", "item", "colour", "unit", "required_qty", "need_by", "supplier_id" FROM `material_requirements`;--> statement-breakpoint
DROP TABLE `material_requirements`;--> statement-breakpoint
ALTER TABLE `__new_material_requirements` RENAME TO `material_requirements`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `material_events` ADD `note` text;--> statement-breakpoint
ALTER TABLE `production_reports` ADD `correction_reason` text;--> statement-breakpoint
ALTER TABLE `shipments` ADD `next_vessel` text;--> statement-breakpoint
ALTER TABLE `shipments` ADD `next_booking_cutoff` text;--> statement-breakpoint
ALTER TABLE `shipments` ADD `next_etd` text;