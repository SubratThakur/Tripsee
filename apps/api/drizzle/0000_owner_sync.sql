CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trips" (
	"owner_id" uuid NOT NULL,
	"id" text NOT NULL,
	"snapshot" jsonb,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "trips_owner_id_id_pk" PRIMARY KEY("owner_id","id"),
	CONSTRAINT "trip_id_matches" CHECK ("trips"."snapshot" IS NULL OR ("trips"."snapshot"->>'id') IS NOT DISTINCT FROM "trips"."id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"profile" jsonb NOT NULL,
	"profile_updated_at" timestamp with time zone,
	"preferences" jsonb DEFAULT '{"pushNotifications":false,"publicProfile":false,"currency":"INR"}'::jsonb NOT NULL,
	"preferences_updated_at" timestamp with time zone,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "email_normalized" CHECK ("users"."email" = lower(trim("users"."email")))
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expiry_idx" ON "sessions" USING btree ("expires_at");