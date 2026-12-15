CREATE TABLE "accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"free_photo_used" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guest_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text,
	"free_photo_used" boolean DEFAULT false NOT NULL,
	CONSTRAINT "guest_sessions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id")
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" text,
	"guest_session_id" text,
	"additional_prompt" text,
	"remove_construction_debris" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "jobs_one_owner" CHECK (("jobs"."account_id" is null) <> ("jobs"."guest_session_id" is null)),
	CONSTRAINT "jobs_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id"),
	CONSTRAINT "jobs_guest_session_id_guest_sessions_id_fk" FOREIGN KEY ("guest_session_id") REFERENCES "public"."guest_sessions"("id")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"job_id" uuid PRIMARY KEY NOT NULL,
	"checkout_attempt_id" uuid NOT NULL,
	"account_id" text,
	"guest_session_id" text,
	"status" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text NOT NULL,
	"quantity" integer NOT NULL,
	"stripe_checkout_session_id" text,
	"stripe_payment_intent_id" text,
	"customer_email" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "orders_one_owner" CHECK (("orders"."account_id" is null) <> ("orders"."guest_session_id" is null)),
	CONSTRAINT "orders_status_check" CHECK ("orders"."status" in ('pending', 'paid', 'failed', 'expired')),
	CONSTRAINT "orders_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id"),
	CONSTRAINT "orders_guest_session_id_guest_sessions_id_fk" FOREIGN KEY ("guest_session_id") REFERENCES "public"."guest_sessions"("id")
);
--> statement-breakpoint
CREATE TABLE "photos" (
	"job_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"status" text NOT NULL,
	"original_key" text NOT NULL,
	"preview_key" text,
	"result_key" text,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"response_id" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "photos_job_id_id_pk" PRIMARY KEY("job_id","id"),
	CONSTRAINT "photos_status_check" CHECK ("photos"."status" in ('pending_upload', 'draft', 'queued', 'processing', 'saving', 'completed', 'failed', 'discarded')),
	CONSTRAINT "photos_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX ASYNC "guest_sessions_account_idx" ON "guest_sessions"("account_id");
--> statement-breakpoint
CREATE INDEX ASYNC "jobs_account_created_idx" ON "jobs"("account_id", "created_at");
--> statement-breakpoint
CREATE INDEX ASYNC "jobs_guest_session_created_idx" ON "jobs"("guest_session_id", "created_at");
--> statement-breakpoint
CREATE INDEX ASYNC "jobs_expires_idx" ON "jobs"("expires_at");
--> statement-breakpoint
CREATE INDEX ASYNC "orders_expires_idx" ON "orders"("expires_at");
