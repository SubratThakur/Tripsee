# ADR 006 · Private and shared trip expenses

Accepted for the connected MVP. Apply migration 0005_expense_ledgers first.

## Boundaries

Trips already have private expenses keyed by planning names and a private INR
budget. Those remain in owner sync, including its offline queue. Names can refer
to people without accounts. No name matching or automatic publication takes
place. New owner writes validate shares and two-decimal amounts. A malformed
legacy entry remains readable and is flagged for removal and re-entry before
sync. A trip duplicate starts with no bills or repayments.

A shared ledger starts empty with INR, no budget and revision zero. A trip owner
can change the currency while empty and set a shared budget independently.
All eligible members see the entire shared history, including notes, even if
they joined later. Only the separate expenses endpoint returns shared entries.
The itinerary projection stays unchanged.

| Action | Owner | Admin | Traveler | Follower |
| --- | --- | --- | --- | --- |
| Read ledger and add expenses | Yes | Yes | Yes | No |
| Edit or remove expenses | All | All | Own entries | No |
| Record suggested repayments | All | All | As payer or recipient | No |
| Delete a repayment | All | All | Own entries | No |
| Set shared budget and currency | Yes | No | No | No |

The authenticated creator and the person paying a bill can differ. Shared
participants use account UUIDs. Removal or downgrade revokes access and excludes
that account from new bills. Former accounts remain identified by a shortened
ID on existing entries. Historical balances can still be settled.

## Calculations

Use integer minor units throughout calculations. Convert private decimal
amounts at the boundary. An equal split gives each selected person the integer
quotient, then distributes one leftover unit per person in recorded selection
order. Custom shares must be positive and sum exactly to the expense. The payer
can be excluded from the split.

A positive balance means the person should receive money. Net equals expenses
paid minus allocated shares plus repayments sent minus repayments received.
Suggested transfers pair the largest debts with the largest credits, breaking
ties by account ID. Only exact current suggestions can be recorded. Correct a
repayment by deleting and recording again. These entries never move money or
increase trip spending. Changing a previous bill can change who owes money
after a recorded repayment.

## Concurrency and limits

Shared writes run online. They lock the live trip row used by membership changes
and deletion, check the current role and compare the ledger revision. A stale
request returns HTTP 409. The client keeps an open draft for review and requires
a reload to see newer entries. Losing access clears the displayed ledger on the
next access check. Shared data stays out of the owner outbox and device storage.

One JSONB row per trip keeps each transaction and balance calculation simple.
The row holds up to 1,000 entries with a 4 MiB serialized entry limit. Amounts
are bounded at 99,999,999,999 minor units per entry or budget. This keeps sums
within safe integer precision. Each write replaces the row. Revisit normalized
entries and pagination for larger groups or sustained concurrent writes to one
trip. Trip deletion clears the row in the tombstone transaction. No new external
service or paid provider is needed.
