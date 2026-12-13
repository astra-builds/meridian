CREATE TABLE `actions` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`risk_id` text,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`effect_json` text,
	`status` text NOT NULL,
	`required_role` text NOT NULL,
	`created_by` text NOT NULL,
	`decided_by` text,
	`decided_at` text,
	`executed_at` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`decided_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `ai_calls` (
	`id` text PRIMARY KEY NOT NULL,
	`task` text NOT NULL,
	`input_hash` text NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`status` text NOT NULL,
	`latency_ms` integer,
	`output_json` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_calls_lookup` ON `ai_calls` (`task`,`model`,`input_hash`);--> statement-breakpoint
CREATE TABLE `buyers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`type` text NOT NULL,
	`summary` text NOT NULL,
	`data_json` text,
	`source_type` text NOT NULL,
	`source_id` text,
	`actor_id` text,
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `events_order` ON `events` (`order_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `factories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `lines` (
	`id` text PRIMARY KEY NOT NULL,
	`factory_id` text NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`factory_id`) REFERENCES `factories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `material_events` (
	`id` text PRIMARY KEY NOT NULL,
	`requirement_id` text NOT NULL,
	`kind` text NOT NULL,
	`qty` real NOT NULL,
	`date` text NOT NULL,
	`state` text NOT NULL,
	`source_type` text NOT NULL,
	`source_id` text,
	`actor_id` text,
	`recorded_at` text NOT NULL,
	`supersedes_id` text,
	FOREIGN KEY (`requirement_id`) REFERENCES `material_requirements`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supersedes_id`) REFERENCES `material_events`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `material_requirements` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`item` text NOT NULL,
	`colour` text,
	`unit` text NOT NULL,
	`required_qty` real NOT NULL,
	`need_by` text NOT NULL,
	`supplier_id` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`external_id` text NOT NULL,
	`channel` text NOT NULL,
	`added_by` text NOT NULL,
	`direction` text NOT NULL,
	`party_type` text NOT NULL,
	`party_id` text NOT NULL,
	`sender_name` text NOT NULL,
	`body` text NOT NULL,
	`sent_at` text NOT NULL,
	`order_id` text,
	`status` text NOT NULL,
	FOREIGN KEY (`added_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `messages_external_id` ON `messages` (`external_id`);--> statement-breakpoint
CREATE TABLE `order_stages` (
	`order_id` text NOT NULL,
	`stage` text NOT NULL,
	`target_qty` integer NOT NULL,
	`planned_start` text NOT NULL,
	`planned_end` text NOT NULL,
	`daily_plan` integer NOT NULL,
	PRIMARY KEY(`order_id`, `stage`),
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`po_number` text NOT NULL,
	`buyer_id` text NOT NULL,
	`merchandiser_id` text NOT NULL,
	`factory_id` text NOT NULL,
	`style` text NOT NULL,
	`qty` integer NOT NULL,
	`ex_factory_date` text NOT NULL,
	`ship_cutoff` text NOT NULL,
	FOREIGN KEY (`buyer_id`) REFERENCES `buyers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`merchandiser_id`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`factory_id`) REFERENCES `factories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_po_number` ON `orders` (`po_number`);--> statement-breakpoint
CREATE TABLE `personas` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`buyer_id` text,
	`factory_id` text,
	FOREIGN KEY (`buyer_id`) REFERENCES `buyers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`factory_id`) REFERENCES `factories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `production_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`stage` text NOT NULL,
	`line_id` text NOT NULL,
	`report_date` text NOT NULL,
	`good` integer NOT NULL,
	`reject` integer DEFAULT 0 NOT NULL,
	`rework` integer DEFAULT 0 NOT NULL,
	`downtime_min` integer DEFAULT 0 NOT NULL,
	`note` text,
	`unusual_reason` text,
	`reported_by` text NOT NULL,
	`reported_at` text NOT NULL,
	`corrects_id` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`line_id`) REFERENCES `lines`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reported_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`corrects_id`) REFERENCES `production_reports`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reports_one_original` ON `production_reports` (`order_id`,`stage`,`line_id`,`report_date`) WHERE corrects_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `reports_corrected_once` ON `production_reports` (`corrects_id`);--> statement-breakpoint
CREATE TABLE `proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`message_id` text NOT NULL,
	`category` text NOT NULL,
	`order_id` text,
	`candidate_order_ids` text NOT NULL,
	`fields_json` text NOT NULL,
	`confidence` real,
	`method` text NOT NULL,
	`status` text NOT NULL,
	`reviewed_by` text,
	`reviewed_at` text,
	FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `personas`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `risks` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`rule` text NOT NULL,
	`severity` text NOT NULL,
	`title` text NOT NULL,
	`reasons_json` text NOT NULL,
	`slip_days_likely` integer,
	`slip_days_best` integer,
	`slip_days_worst` integer,
	`owner_role` text NOT NULL,
	`computed_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `risks_order_rule` ON `risks` (`order_id`,`rule`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `shipment_milestones` (
	`id` text PRIMARY KEY NOT NULL,
	`shipment_id` text NOT NULL,
	`kind` text NOT NULL,
	`planned_at` text NOT NULL,
	`actual_at` text,
	FOREIGN KEY (`shipment_id`) REFERENCES `shipments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `shipments` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`route` text NOT NULL,
	`vessel` text NOT NULL,
	`booking_cutoff` text NOT NULL,
	`etd` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shipments_order` ON `shipments` (`order_id`);--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL
);
