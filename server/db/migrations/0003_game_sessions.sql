CREATE TABLE `game_session` (
	`id` text PRIMARY KEY NOT NULL,
	`quiz_id` text NOT NULL,
	`host_id` text NOT NULL,
	`pin` text NOT NULL,
	`quiz_title` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`player_count` integer DEFAULT 0 NOT NULL,
	`summary` text,
	FOREIGN KEY (`quiz_id`) REFERENCES `quiz`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`host_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `game_session_quiz_idx` ON `game_session` (`quiz_id`);