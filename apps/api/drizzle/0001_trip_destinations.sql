ALTER TABLE "trips" ADD CONSTRAINT "trip_destinations_valid" CHECK (CASE
    WHEN "trips"."snapshot"->'destinations' IS NULL THEN true
    WHEN jsonb_typeof("trips"."snapshot"->'destinations') = 'array' THEN
      jsonb_array_length("trips"."snapshot"->'destinations') BETWEEN 1 AND 30
      AND ("trips"."snapshot" #> '{destinations,0,name}') IS NOT DISTINCT FROM ("trips"."snapshot"->'destination')
      AND jsonb_array_length(jsonb_path_query_array("trips"."snapshot",
        '$.destinations[*] ? (@.type() == "object" && @.id.type() == "string" && @.name.type() == "string")'
      )) = jsonb_array_length("trips"."snapshot"->'destinations')
    ELSE false
  END);