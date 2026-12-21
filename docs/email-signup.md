# Email verification for TripSee

Use a dedicated Gmail account for low-volume testing. The Google sign-in
client ID cannot send email. The sender address is visible to recipients.

1. [Create a Google account](https://accounts.google.com/signup) with a new Gmail address.
   Keep this separate from work and personal inboxes.
2. On that account, [enable 2-Step Verification](https://myaccount.google.com/signinoptions/two-step-verification).
3. Open [App passwords](https://myaccount.google.com/apppasswords), check the
   account, and create one named **TripSee signup**. If unavailable, see
   [Google’s eligibility notes](https://support.google.com/accounts/answer/185833).
4. From the project root, run `pnpm setup:email` in a private terminal.
   Enter the sender address and app password at the hidden prompt. Never use
   the account password, paste secrets into chat or put them in mobile settings.
5. Apply migration `0008_signup_codes` and restart the API using
   [local setup](local-setup.md). For Compose, run `docker compose up -d --build api`.

The setup command checks SMTP authentication without sending mail. It saves
`TRIPSEE_GMAIL_USER`, `TRIPSEE_GMAIL_APP_PASSWORD` and a random `TRIPSEE_OTP_KEY`
to the ignored root `.env`. For deployment use a server secret manager and the
same 64-hex-character key on every API replica. Changing it invalidates pending
codes. Revoke the app password if exposed. Keep the app on HTTPS outside local testing.

## Check signup

Choose **Create account**, enter a new email address and complete the form.
Choose **Send verification code**. Check the inbox and spam folder, then enter
the six digits and tap **Verify and create account**. Sign out and sign back in
with the email and password. Existing users keep their original login method.

Codes expire after 10 minutes or five incorrect attempts. Resending replaces
the previous code. Wait 60 seconds between sends, with at most five per address
in an hour. A successful signup consumes the code and creates the user and
session in one transaction. No password is sent to the API until verification.
With no sender configured, signup returns 503. No bypass or printed code is available.

Gmail has [sending limits](https://support.google.com/mail/answer/22839).
For a public launch, add abuse monitoring and use a transactional email service
with sufficient quota for signup bursts and resends.
