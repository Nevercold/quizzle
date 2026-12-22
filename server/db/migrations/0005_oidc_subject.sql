DROP INDEX `user_email_unique`;--> statement-breakpoint
ALTER TABLE `user` ADD `oidc_subject` text;--> statement-breakpoint
CREATE UNIQUE INDEX `user_oidcSubject_unique` ON `user` (`oidc_subject`);