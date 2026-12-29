ALTER TABLE "labels" ADD CONSTRAINT "labels_name_key" UNIQUE("name");--> statement-breakpoint
ALTER TABLE "task_statuses" ADD CONSTRAINT "task_statuses_name_key" UNIQUE("name");