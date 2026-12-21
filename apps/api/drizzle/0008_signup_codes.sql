CREATE TABLE "signup_codes" (
	"email" text PRIMARY KEY NOT NULL,
	"digest" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"sends" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE INDEX "signup_window_idx" ON "signup_codes" USING btree ("window_start");