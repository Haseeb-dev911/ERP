-- Emails are stored trimmed and lowercase, so users_email_key rejects duplicates that differ only in case or spacing.
-- If two existing accounts collapse to one address this migration fails; merge them by hand first.
UPDATE "users" SET "email" = lower(regexp_replace("email", '^\s+|\s+$', '', 'g'))
  WHERE "email" <> lower(regexp_replace("email", '^\s+|\s+$', '', 'g'));
ALTER TABLE "users" ADD CONSTRAINT "users_email_normalized" CHECK ("email" = lower("email") AND "email" !~ '\s');
