CREATE TABLE "group_polls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_id" uuid NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"type" text NOT NULL,
	"options" text[] NOT NULL,
	"deadline" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"decision" integer,
	"decision_note" text,
	CONSTRAINT "poll_type_valid" CHECK ("group_polls"."type" IN ('single', 'multiple', 'yesno')),
	CONSTRAINT "poll_options_valid" CHECK (CASE WHEN array_ndims("group_polls"."options") = 1 THEN
    cardinality("group_polls"."options") BETWEEN 2 AND 12
    AND array_position("group_polls"."options", NULL) IS NULL
    AND ("group_polls"."type" <> 'yesno' OR "group_polls"."options" = ARRAY['Yes', 'No'])
    ELSE false END),
	CONSTRAINT "poll_decision_valid" CHECK ("group_polls"."decision" IS NULL OR (
    "group_polls"."closed_at" IS NOT NULL AND "group_polls"."decision" >= 0
    AND "group_polls"."decision" < cardinality("group_polls"."options")
  ))
);
--> statement-breakpoint
CREATE TABLE "poll_ballots" (
	"poll_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"choices" integer[] NOT NULL,
	CONSTRAINT "poll_ballots_poll_id_user_id_pk" PRIMARY KEY("poll_id","user_id"),
	CONSTRAINT "ballot_choices_valid" CHECK (CASE WHEN array_ndims("poll_ballots"."choices") = 1 THEN
    cardinality("poll_ballots"."choices") BETWEEN 1 AND 12
    AND array_position("poll_ballots"."choices", NULL) IS NULL
    AND 0 <= ALL("poll_ballots"."choices") AND 11 >= ALL("poll_ballots"."choices")
    ELSE false END)
);
--> statement-breakpoint
ALTER TABLE "group_polls" ADD CONSTRAINT "group_polls_share_id_trips_share_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."trips"("share_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_polls" ADD CONSTRAINT "group_polls_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_ballots" ADD CONSTRAINT "poll_ballots_poll_id_group_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."group_polls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_ballots" ADD CONSTRAINT "poll_ballots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "polls_trip_created_idx" ON "group_polls" USING btree ("share_id","created_at");--> statement-breakpoint
CREATE INDEX "polls_creator_idx" ON "group_polls" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "ballots_user_idx" ON "poll_ballots" USING btree ("user_id");