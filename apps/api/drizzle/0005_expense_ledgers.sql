CREATE TABLE "expense_ledgers" (
	"share_id" uuid PRIMARY KEY NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"budget_minor" bigint,
	"entries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "ledger_revision_positive" CHECK ("expense_ledgers"."revision" > 0),
	CONSTRAINT "ledger_currency_valid" CHECK ("expense_ledgers"."currency" IN ('INR', 'USD', 'EUR')),
	CONSTRAINT "ledger_budget_valid" CHECK ("expense_ledgers"."budget_minor" BETWEEN 1 AND 99999999999),
	CONSTRAINT "ledger_entries_valid" CHECK (CASE
    WHEN jsonb_typeof("expense_ledgers"."entries") = 'array' THEN
      jsonb_array_length("expense_ledgers"."entries") <= 1000 AND
      jsonb_array_length(jsonb_path_query_array("expense_ledgers"."entries",
        'strict $[*] ? (@.type() == "object")
          ? (exists(@.kind) && exists(@.amountMinor))
          ? (@.kind == "expense" || @.kind == "repayment")
          ? (@.amountMinor.type() == "number")
          ? (@.amountMinor >= 1 && @.amountMinor <= 99999999999 && @.amountMinor == @.amountMinor.floor())'
      )) = jsonb_array_length("expense_ledgers"."entries")
    ELSE false
  END)
);
--> statement-breakpoint
ALTER TABLE "expense_ledgers" ADD CONSTRAINT "expense_ledgers_share_id_trips_share_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."trips"("share_id") ON DELETE cascade ON UPDATE no action;