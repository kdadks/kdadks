CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE
  existing_job BIGINT;
BEGIN
  FOR existing_job IN
    SELECT jobid FROM cron.job WHERE jobname = 'esign-edge-worker'
  LOOP
    PERFORM cron.unschedule(existing_job);
  END LOOP;

  PERFORM cron.schedule(
    'esign-edge-worker',
    '* * * * *',
    $job$
      SELECT net.http_post(
        url := (
          SELECT decrypted_secret
          FROM vault.decrypted_secrets
          WHERE name = 'esign_worker_url'
        ),
        headers := jsonb_build_object(
          'content-type', 'application/json',
          'apikey', (
            SELECT decrypted_secret
            FROM vault.decrypted_secrets
            WHERE name = 'esign_publishable_key'
          ),
          'x-esign-worker-secret', (
            SELECT decrypted_secret
            FROM vault.decrypted_secrets
            WHERE name = 'esign_worker_secret'
          )
        ),
        body := jsonb_build_object('scheduled_at', NOW())
      );
    $job$
  );
END $$;
