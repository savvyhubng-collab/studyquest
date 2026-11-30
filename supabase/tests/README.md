# Database smoke tests

Apply schema.sql and migrations 002 through 016, then run:

    psql "$env:SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/001_scoring_and_security.sql

The script is read-only. It verifies critical functions, advanced scoring support, the 200 XP cap, required columns, and that anonymous users cannot read answer keys.