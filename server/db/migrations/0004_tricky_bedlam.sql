DROP TABLE `shipment_milestones`;--> statement-breakpoint
ALTER TABLE `lines` ADD `stage` text DEFAULT 'sewing' NOT NULL;--> statement-breakpoint
ALTER TABLE `material_requirements` ADD `needed_for` text DEFAULT 'cutting' NOT NULL;--> statement-breakpoint
UPDATE `lines` SET `stage` = lower(substr(`name`, 1, instr(`name`, ' ') - 1)) WHERE `name` IN ('Cutting section', 'Finishing section', 'Packing section');
