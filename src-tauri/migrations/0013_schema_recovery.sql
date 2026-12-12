-- Repair of databases whose schema drifted from the migration files is done by
-- database::schema::recover, which runs inside this migration's transaction.
SELECT 1;
