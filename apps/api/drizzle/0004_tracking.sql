ALTER TABLE "trips" ADD CONSTRAINT "trip_activity_status_valid" CHECK (CASE
    WHEN "trips"."snapshot"->'activities' IS NULL THEN true
    WHEN jsonb_typeof("trips"."snapshot"->'activities') = 'array' THEN
      jsonb_array_length(jsonb_path_query_array("trips"."snapshot",
        'strict $.activities[*] ? (@.type() == "object") ? (exists(@.status))
          ? (@.status == "planned" || @.status == "completed" || @.status == "skipped")'
      )) = jsonb_array_length("trips"."snapshot"->'activities')
    ELSE false
  END);--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trip_visited_ids_valid" CHECK (CASE
    WHEN "trips"."snapshot"->'visitedDestinationIds' IS NULL THEN true
    WHEN jsonb_typeof("trips"."snapshot"->'visitedDestinationIds') = 'array' THEN
      jsonb_array_length("trips"."snapshot"->'visitedDestinationIds') <= 30
      AND NOT jsonb_path_exists("trips"."snapshot",
        'strict $.visitedDestinationIds[*] ? (@.type() != "string" || @ like_regex "^[[:space:]]*$")')
    ELSE false
  END);