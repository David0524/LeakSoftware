-- Arrival windows on a job (owner, 2026-12-17, docs/plans/arrival-windows.md): the customer was
-- told "between 9 and 11 AM". arrival_from and arrival_to are that promise; scheduled_start stays
-- the planned arrival, which planning (Optimize, moves, Plan Week) slides inside the window. Both
-- or neither, the end after the start, at most 12 hours. As 20261012007000_on_my_way.sql for the
-- grants and sync, and create_job as 20261022000900_repair_no_checklist.sql, with the window.

alter table public.job
  add column arrival_from timestamptz,
  add column arrival_to timestamptz,
  add constraint job_arrival_window check (
    (arrival_from is null) = (arrival_to is null)
    and (arrival_from is null
         or (arrival_to > arrival_from and arrival_to <= arrival_from + interval '12 hours'))
  );

grant insert (arrival_from, arrival_to), update (arrival_from, arrival_to)
  on public.job to authenticated;
update app.sync_table
set insert_columns = insert_columns || '{arrival_from,arrival_to}',
    update_columns = update_columns || '{arrival_from,arrival_to}'
where table_name = 'job';

create or replace function public.create_job(
  target_company uuid,
  new_customer jsonb,
  existing_customer uuid,
  new_property jsonb,
  existing_property uuid,
  job jsonb,
  components jsonb
) returns uuid
language plpgsql security invoker set search_path = public, app, pg_temp as $$
declare
  cp record;
  new_job uuid;
  c jsonb;
  comp uuid;
  r record;
begin
  select * into cp from app.customer_and_pool(target_company, new_customer, existing_customer,
                                              new_property, existing_property);
  insert into public.job (company_id, type, property_id, bill_to_customer_id, status,
                          assigned_user_id, second_tech_id, scheduled_start, scheduled_end,
                          arrival_from, arrival_to, summary_notes, fee_cents, intake)
  values (target_company,
          case when job ->> 'type' in ('maintenance', 'repair', 'inspection') then job ->> 'type'
               else 'detection' end,
          cp.prop, cp.cust, job ->> 'status',
          (job ->> 'assigned_user_id')::uuid, (job ->> 'second_tech_id')::uuid,
          (job ->> 'scheduled_start')::timestamptz, (job ->> 'scheduled_end')::timestamptz,
          (job ->> 'arrival_from')::timestamptz, (job ->> 'arrival_to')::timestamptz,
          job ->> 'summary_notes', (job ->> 'fee_cents')::integer, job -> 'intake')
  returning id into new_job;

  if job ->> 'type' = 'repair' and jsonb_typeof(job -> 'repairs') = 'array' then
    for r in select e.value as v, e.ordinality - 1 as n
             from jsonb_array_elements(job -> 'repairs') with ordinality e loop
      insert into public.job_repair (company_id, job_id, price_book_item_id, description,
                                     price_cents, sort_order)
      values (target_company, new_job, (r.v ->> 'price_book_item_id')::uuid,
              trim(r.v ->> 'description'), (r.v ->> 'price_cents')::integer, r.n);
    end loop;
  end if;

  -- A repair job has no checklist (owner, 2026-10-22), whatever a client sends.
  for c in select * from jsonb_array_elements(
             case when job ->> 'type' = 'repair' then '[]'::jsonb
                  else coalesce(components, '[]') end) loop
    insert into public.job_component (company_id, job_id, component_type_id, instance_number,
                                      label, sort_order)
    values (target_company, new_job, (c ->> 'component_type_id')::uuid,
            (c ->> 'instance_number')::integer, c ->> 'label', (c ->> 'sort_order')::integer)
    returning id into comp;
    insert into public.checklist_item_result (company_id, job_id, job_component_id, status)
    values (target_company, new_job, comp, 'pending');
  end loop;
  return new_job;
end
$$;
