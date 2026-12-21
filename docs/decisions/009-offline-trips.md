# ADR 009 — View ongoing trips offline

This decision supersedes earlier references to editing while offline in connected mode.
Demo mode remains local. Edits queued before connection loss remain in the existing
owner sync store and resume after authentication. Unsaved shared drafts are temporary.

## Eligibility

The authenticated API reads owner IDs and accepted memberships in a read-only,
repeatable-read PostgreSQL transaction. A trip must have both dates and include
the device's calendar day. Followers, pending invitations, deleted snapshots
and planning names never confer access. The server returns the owner's own
plan or the existing collaboration projection for admins and travelers,
plus the member roster, group ledger and the caller's poll results. Private
booking fields, personal polls, personal expenses, invitation tokens and
other people's individual ballots stay out of collaborator copies.

## Lifecycle

The phone requests all qualifying trips on session start, foreground, every
minute while active and after successful trip or sharing writes. It refreshes
membership when the inbox loads. A confirmed loss of access removes that
shared trip before another download. A successful empty snapshot clears the file.

The device encrypts the snapshot with XChaCha20-Poly1305 using a fresh nonce for
each save. A random key lives with the sign-in in SecureStore. The API URL is
authenticated with the content. The file lives in the app cache and may be
evicted. Logout clears the file and the saved sign-in. A new login rotates the key.
The separate editable owner store remains in AsyncStorage and is never opened
by the offline viewer.

On connection loss the app detaches the active token and unmounts editing and
sync. The offline viewer checks the saved identity, API, trip dates, member role
and session expiration. It rechecks at midnight, session expiry and foreground.
A disconnected device cannot learn about a remote revocation immediately.
The cached view can last until reconnect, trip end or session expiry. The
device clock determines the local cutoff. Reconnecting verifies the account
before restoring editing.

## Device check

1. Use one ongoing owned trip, a traveler membership and a follower membership.
   Wait for two saved trips. Keep an upcoming trip for the date boundary check.
2. Disconnect the test API or enable airplane mode. Restart the app. Only the
   owned and traveler trips should appear, with the last save time.
3. Open each plan, filter visits, and browse polls and expenses. Confirm the
   absence of editing, vote, payment, invitation and deletion controls.
4. Restore connectivity. Verify normal controls return. Downgrade the traveler
   to follower, refresh the shared inbox and repeat the offline check. Only the
   owner's trip should remain. Log out and verify no saved trips reopen.
