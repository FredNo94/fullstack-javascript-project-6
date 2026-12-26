CREATE TABLE "labels" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks_labels" (
	"task_id" integer,
	"label_id" integer,
	CONSTRAINT "tasks_labels_pkey" PRIMARY KEY("task_id","label_id")
);
--> statement-breakpoint
ALTER TABLE "tasks_labels" ADD CONSTRAINT "tasks_labels_task_id_tasks_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tasks_labels" ADD CONSTRAINT "tasks_labels_label_id_labels_id_fkey" FOREIGN KEY ("label_id") REFERENCES "labels"("id");