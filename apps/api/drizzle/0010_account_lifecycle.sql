ALTER TABLE users ADD COLUMN apple_subject text UNIQUE;
--> statement-breakpoint
ALTER TABLE users DROP CONSTRAINT user_login_method;
--> statement-breakpoint
ALTER TABLE users ADD CONSTRAINT user_login_method CHECK (num_nonnulls(password_hash, google_subject, apple_subject) = 1);
--> statement-breakpoint
CREATE TABLE password_reset_codes (LIKE signup_codes INCLUDING ALL);
