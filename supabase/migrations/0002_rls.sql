-- Row level security for the wholesale CRM.
--
-- Every table that carries an org_id is isolated per organisation.  Imported
-- Innoventry rows are readable by all members but can only be changed through
-- CRM-owned columns (notes, tags, dispatch, follow-ups).  The service role used
-- by the sync agent bypasses RLS, which is how source data is refreshed.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select org_id from public.profiles
    where id = auth.uid() and is_active
    limit 1;
$$;

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select role from public.profiles
    where id = auth.uid() and is_active
    limit 1;
$$;

create or replace function public.has_app_role(variadic roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(public.current_app_role() = any (roles), false);
$$;

revoke all on function public.current_org_id() from public;
revoke all on function public.current_app_role() from public;
revoke all on function public.has_app_role(text[]) from public;
grant execute on function public.current_org_id() to authenticated;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.has_app_role(text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS on every org-scoped table and allow members to read.
-- ---------------------------------------------------------------------------
do $$
declare
    t text;
    tables text[] := array[
        'organizations','profiles','customers','customer_addresses','suppliers','products',
        'sales_invoices','sales_invoice_items','customer_payments','payment_allocations',
        'purchase_invoices','purchase_invoice_items','supplier_payments',
        'sales_returns','sales_return_items','purchase_returns','purchase_return_items',
        'dispatches','parcels','courier_events','reminders','follow_up_tasks','expenses',
        'attachments','notification_logs','sync_history','source_snapshots','audit_logs',
        'customer_ledgers','supplier_ledgers'
    ];
begin
    foreach t in array tables loop
        execute format('alter table public.%I enable row level security', t);
        execute format('drop policy if exists "%s_select_member" on public.%I', t, t);
        if t = 'organizations' then
            execute format(
                'create policy "%s_select_member" on public.%I for select to authenticated using (id = public.current_org_id())',
                t, t
            );
        else
            execute format(
                'create policy "%s_select_member" on public.%I for select to authenticated using (org_id = public.current_org_id())',
                t, t
            );
        end if;
    end loop;
end;
$$;

-- roles is global reference data.
alter table public.roles enable row level security;
drop policy if exists roles_select_all on public.roles;
create policy roles_select_all on public.roles for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Staff-writable operational tables.
-- owner/admin/manager: full operational writes.
-- accountant: financial records.  sales: customers and follow-ups.
-- dispatch: dispatch records.
-- ---------------------------------------------------------------------------
do $$
declare
    t text;
    staff text[] := array[
        'customers','customer_addresses','suppliers','products','sales_invoices',
        'customer_payments','payment_allocations','purchase_invoices',
        'purchase_invoice_items','supplier_payments','sales_returns','sales_return_items',
        'purchase_returns','purchase_return_items','reminders','follow_up_tasks','expenses',
        'attachments','notification_logs'
    ];
begin
    foreach t in array staff loop
        execute format('drop policy if exists "%s_write_staff" on public.%I', t, t);
        execute format(
            'create policy "%s_write_staff" on public.%I for insert to authenticated with check (org_id = public.current_org_id() and public.has_app_role(''owner'',''admin'',''manager'',''accountant''))',
            t, t
        );
        execute format('drop policy if exists "%s_update_staff" on public.%I', t, t);
        execute format(
            'create policy "%s_update_staff" on public.%I for update to authenticated using (org_id = public.current_org_id() and public.has_app_role(''owner'',''admin'',''manager'',''accountant'')) with check (org_id = public.current_org_id())',
            t, t
        );
    end loop;
end;
$$;

-- Deletes are deliberately restricted. Imported rows are cancelled instead of
-- removed so the audit trail stays intact.
do $$
declare
    t text;
    deletable text[] := array[
        'customer_addresses','reminders','follow_up_tasks','expenses','attachments','notification_logs'
    ];
begin
    foreach t in array deletable loop
        execute format('drop policy if exists "%s_delete_admin" on public.%I', t, t);
        execute format(
            'create policy "%s_delete_admin" on public.%I for delete to authenticated using (org_id = public.current_org_id() and public.has_app_role(''owner'',''admin'',''manager''))',
            t, t
        );
    end loop;
end;
$$;

-- Sales staff can maintain customer records and reminders.
do $$
declare
    t text;
begin
    foreach t in array array['customers','customer_addresses','reminders','follow_up_tasks'] loop
        execute format('drop policy if exists "%s_write_sales" on public.%I', t, t);
        execute format(
            'create policy "%s_write_sales" on public.%I for insert to authenticated with check (org_id = public.current_org_id() and public.has_app_role(''sales''))',
            t, t
        );
        execute format('drop policy if exists "%s_update_sales" on public.%I', t, t);
        execute format(
            'create policy "%s_update_sales" on public.%I for update to authenticated using (org_id = public.current_org_id() and public.has_app_role(''sales'')) with check (org_id = public.current_org_id())',
            t, t
        );
    end loop;
end;
$$;

-- Dispatch staff can maintain dispatch and parcel records.
do $$
declare
    t text;
begin
    foreach t in array array['dispatches','parcels','courier_events'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('drop policy if exists "%s_select_member" on public.%I', t, t);
        execute format(
            'create policy "%s_select_member" on public.%I for select to authenticated using (org_id = public.current_org_id())',
            t, t
        );
        execute format('drop policy if exists "%s_write_dispatch" on public.%I', t, t);
        execute format(
            'create policy "%s_write_dispatch" on public.%I for all to authenticated using (org_id = public.current_org_id() and public.has_app_role(''owner'',''admin'',''manager'',''dispatch'')) with check (org_id = public.current_org_id() and public.has_app_role(''owner'',''admin'',''manager'',''dispatch''))',
            t, t
        );
    end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sync and audit tables are written by the service role only.
-- ---------------------------------------------------------------------------
do $$
declare
    t text;
begin
    foreach t in array array['sync_history','source_snapshots','customer_ledgers','supplier_ledgers'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('drop policy if exists "%s_select_member" on public.%I', t, t);
        execute format(
            'create policy "%s_select_member" on public.%I for select to authenticated using (org_id = public.current_org_id())',
            t, t
        );
    end loop;
end;
$$;

alter table public.audit_logs enable row level security;
drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin on public.audit_logs
    for select to authenticated
    using (org_id = public.current_org_id() and public.has_app_role('owner', 'admin'));

drop policy if exists audit_logs_insert_member on public.audit_logs;
create policy audit_logs_insert_member on public.audit_logs
    for insert to authenticated
    with check (org_id = public.current_org_id());

-- ---------------------------------------------------------------------------
-- Organisation, profile and settings policies.
-- ---------------------------------------------------------------------------
drop policy if exists organizations_update_admin on public.organizations;
create policy organizations_update_admin on public.organizations
    for update to authenticated
    using (id = public.current_org_id() and public.has_app_role('owner', 'admin'))
    with check (id = public.current_org_id());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
    for update to authenticated
    using (id = auth.uid())
    with check (id = auth.uid() and org_id = public.current_org_id());

drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin on public.profiles
    for update to authenticated
    using (org_id = public.current_org_id() and public.has_app_role('owner', 'admin'))
    with check (org_id = public.current_org_id());

drop policy if exists profiles_insert_admin on public.profiles;
create policy profiles_insert_admin on public.profiles
    for insert to authenticated
    with check (org_id = public.current_org_id() and public.has_app_role('owner', 'admin'));

alter table public.app_settings enable row level security;
drop policy if exists app_settings_select_member on public.app_settings;
create policy app_settings_select_member on public.app_settings
    for select to authenticated
    using (org_id = public.current_org_id());
drop policy if exists app_settings_write_admin on public.app_settings;
create policy app_settings_write_admin on public.app_settings
    for all to authenticated
    using (org_id = public.current_org_id() and public.has_app_role('owner', 'admin'))
    with check (org_id = public.current_org_id() and public.has_app_role('owner', 'admin'));

-- ---------------------------------------------------------------------------
-- Sign-up helper: creates the organisation and first owner profile.
-- Called from a server action with the service role, never from the browser.
-- ---------------------------------------------------------------------------
create or replace function public.bootstrap_organisation(
    p_user_id uuid,
    p_email text,
    p_full_name text,
    p_org_name text,
    p_org_slug text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
begin
    if exists (select 1 from public.profiles where id = p_user_id) then
        select org_id into v_org from public.profiles where id = p_user_id;
        return v_org;
    end if;

    insert into public.organizations (name, slug)
    values (p_org_name, p_org_slug)
    returning id into v_org;

    insert into public.profiles (id, org_id, email, full_name, role)
    values (p_user_id, v_org, p_email, p_full_name, 'owner');

    insert into public.app_settings (org_id, key, value)
    values (v_org, 'sync', '{"company": null, "agent_version": null}'::jsonb);

    return v_org;
end;
$$;

revoke all on function public.bootstrap_organisation(uuid, text, text, text, text) from public;
revoke all on function public.bootstrap_organisation(uuid, text, text, text, text) from authenticated;
grant execute on function public.bootstrap_organisation(uuid, text, text, text, text) to service_role;
