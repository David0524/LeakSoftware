-- Arrival windows on a job (2026-12-17): both ends or neither, the end later, at most 12 hours.
begin;
set search_path = public, extensions;
select no_plan();

create temp table fx as select tests.make_company('a') as a;
grant select on fx to authenticated;
create temp view ids as select (a ->> 'owner')::uuid as owner_a, (a ->> 'job')::uuid as job_a from fx;
grant select on ids to authenticated;

select tests.authenticate_as((select owner_a from ids));
select is(tests.rows_affected(format($$ update job set arrival_from = '2026-12-18 16:00+00',
  arrival_to = '2026-12-18 18:00+00' where id = %L $$, (select job_a from ids))), 1::bigint,
  'an owner gives a job an arrival window');
select throws_ok(format($$ update job set arrival_to = null where id = %L $$, (select job_a from ids)),
  '23514', null, 'a window needs both ends');
select throws_ok(format($$ update job set arrival_to = '2026-12-18 15:00+00' where id = %L $$,
  (select job_a from ids)), '23514', null, 'the end comes after the start');
select throws_ok(format($$ update job set arrival_to = '2026-12-19 06:00+00' where id = %L $$,
  (select job_a from ids)), '23514', null, 'at most 12 hours');
select is(tests.rows_affected(format($$ update job set arrival_from = null, arrival_to = null
  where id = %L $$, (select job_a from ids))), 1::bigint, 'and clears it');
reset role;
select ok((select insert_columns @> '{arrival_from,arrival_to}'
                  and update_columns @> '{arrival_from,arrival_to}'
           from app.sync_table where table_name = 'job'), 'windows sync');
select ok((select prosrc like '%arrival_from%' from pg_proc where proname = 'create_job'),
  'New Job saves the window');

select * from finish();
rollback;
