-- JIT compiling added about 5 s to large Advisory lists and saves nothing on this
-- workload (roadmap 8d, ADR-0055). Set on the database, not per connection, so
-- poolers such as PgBouncer need no extra startup parameter. Takes effect for new
-- connections. A role that does not own the database skips it with a notice:
-- then run this once as the owner.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET jit = off', current_database());
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'jit left on: only the database owner can turn it off';
END
$$;
