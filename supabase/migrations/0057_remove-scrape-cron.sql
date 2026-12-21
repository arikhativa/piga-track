do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'scrape-transactions-daily';

    if exists (select 1 from cron.job) then
      raise exception 'Cannot drop pg_cron: other scheduled jobs remain';
    end if;

    drop extension pg_cron;
  end if;
end $$;
