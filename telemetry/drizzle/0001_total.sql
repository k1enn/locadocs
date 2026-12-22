CREATE TABLE `total` (
	`n` integer NOT NULL
);

--> statement-breakpoint
-- Hand written: keep BEGIN uppercase, D1's remote splitter misses a lowercase one. Retried duplicates insert nothing, so they never fire this.
CREATE TRIGGER `ev_total` AFTER INSERT ON `ev` WHEN NEW.`job` IS NOT NULL BEGIN
	UPDATE `total` SET `n` = `n` + 1;
END;
--> statement-breakpoint
-- After the trigger, so a run landing between the 2 statements is still counted once.
INSERT INTO `total` SELECT count(`job`) FROM `ev`;
