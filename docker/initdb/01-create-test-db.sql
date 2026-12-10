-- Runs only when the Postgres volume is first initialised
-- (docker-entrypoint-initdb.d). Creates the database the e2e suite uses.
--
-- The e2e global setup also creates this database on demand, so this file is a
-- convenience for fresh local setups and CI — not the only path.
CREATE DATABASE enroldesk_test;
