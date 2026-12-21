ALTER TABLE "trips" ADD CONSTRAINT "trip_destination_pins_valid" CHECK (
    jsonb_array_length(jsonb_path_query_array("trips"."snapshot",
      '$.destinations[*] ? (
        (!exists(@.lat) && !exists(@.lng)) ||
        (@.lat.type() == "number" && @.lng.type() == "number" &&
          @.lat >= -90 && @.lat <= 90 && @.lng >= -180 && @.lng <= 180)
      )'
    )) = jsonb_array_length(jsonb_path_query_array("trips"."snapshot", '$.destinations[*]'))
  );