CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"role" text NOT NULL,
	"recipient_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "invitation_role_valid" CHECK ("invitations"."role" IN ('admin', 'traveler', 'follower')),
	CONSTRAINT "invitation_token_present" CHECK (length(trim("invitations"."token_hash")) > 0)
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"share_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "memberships_share_id_user_id_pk" PRIMARY KEY("share_id","user_id"),
	CONSTRAINT "membership_role_valid" CHECK ("memberships"."role" IN ('admin', 'traveler', 'follower'))
);
--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "share_id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "collab_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_share_id_unique" UNIQUE("share_id");--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_share_id_trips_share_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."trips"("share_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_share_id_trips_share_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."trips"("share_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitations_trip_expiry_idx" ON "invitations" USING btree ("share_id","expires_at");--> statement-breakpoint
CREATE INDEX "invitations_creator_idx" ON "invitations" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "invitations_recipient_idx" ON "invitations" USING btree ("recipient_id");--> statement-breakpoint
CREATE INDEX "memberships_user_idx" ON "memberships" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trip_revisions_valid" CHECK ("trips"."revision" >= 1 AND "trips"."collab_revision" >= 0);
