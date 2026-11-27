-- Reporting views used by the dashboard, reports and ledger screens.
-- security_invoker = true means the caller's RLS policies still apply.

-- ---------------------------------------------------------------------------
-- Users compatibility view
-- ---------------------------------------------------------------------------
-- public.profiles is the canonical auth-linked user table.  This view exposes
-- it under the required "users" name without duplicating identity data.
create or replace view public.users
with (security_invoker = true)
as
select
    id,
    org_id,
    email,
    full_name,
    role,
    is_active,
    created_at,
    updated_at
from public.profiles;

-- ---------------------------------------------------------------------------
-- Dashboard KPIs
-- ---------------------------------------------------------------------------
create or replace view public.v_dashboard_kpis
with (security_invoker = true)
as
select
    o.id as org_id,
    coalesce(sum(si.total_amount) filter (
        where si.invoice_date >= date_trunc('month', current_date)::date
          and not si.is_cancelled
    ), 0) as month_sales,
    coalesce(sum(si.received_amount) filter (
        where si.invoice_date >= date_trunc('month', current_date)::date
          and not si.is_cancelled
    ), 0) as month_collected,
    coalesce(sum(si.total_amount) filter (
        where si.invoice_date >= (date_trunc('month', current_date) - interval '1 month')::date
          and si.invoice_date < date_trunc('month', current_date)::date
          and not si.is_cancelled
    ), 0) as previous_month_sales,
    count(*) filter (
        where si.invoice_date >= date_trunc('month', current_date)::date
          and not si.is_cancelled
    ) as month_invoice_count,
    coalesce(sum(si.outstanding_amount) filter (
        where si.payment_status <> 'paid' and not si.is_cancelled
    ), 0) as total_receivables,
    count(*) filter (
        where si.outstanding_amount > 0
          and si.due_date < current_date
          and not si.is_cancelled
    ) as overdue_invoice_count,
    coalesce(sum(si.outstanding_amount) filter (
        where si.outstanding_amount > 0
          and si.due_date < current_date
          and not si.is_cancelled
    ), 0) as overdue_amount,
    (select count(*) from public.customers c where c.org_id = o.id and c.is_active) as active_customers,
    (select count(*) from public.products p where p.org_id = o.id and p.is_active) as active_products
from public.organizations o
left join public.sales_invoices si on si.org_id = o.id
group by o.id;

-- ---------------------------------------------------------------------------
-- Monthly sales trend (last 24 months)
-- ---------------------------------------------------------------------------
create or replace view public.v_monthly_sales
with (security_invoker = true)
as
select
    si.org_id,
    date_trunc('month', si.invoice_date)::date as month,
    count(*) as invoice_count,
    coalesce(sum(si.total_amount), 0) as sales_amount,
    coalesce(sum(si.received_amount), 0) as collected_amount,
    coalesce(sum(si.outstanding_amount), 0) as outstanding_amount
from public.sales_invoices si
where not si.is_cancelled
  and si.invoice_date >= (date_trunc('month', current_date) - interval '23 months')::date
group by si.org_id, date_trunc('month', si.invoice_date)::date
order by month;

-- ---------------------------------------------------------------------------
-- Top customers
-- ---------------------------------------------------------------------------
create or replace view public.v_customer_sales
with (security_invoker = true)
as
select
    si.org_id,
    si.customer_id,
    coalesce(c.name, si.customer_name) as customer_name,
    c.city,
    c.mobile,
    count(*) as invoice_count,
    coalesce(sum(si.total_amount), 0) as sales_amount,
    coalesce(sum(si.received_amount), 0) as collected_amount,
    coalesce(sum(si.outstanding_amount), 0) as outstanding_amount,
    max(si.invoice_date) as last_invoice_date
from public.sales_invoices si
left join public.customers c on c.id = si.customer_id
where not si.is_cancelled
group by si.org_id, si.customer_id, coalesce(c.name, si.customer_name), c.city, c.mobile;

-- ---------------------------------------------------------------------------
-- Receivables with ageing buckets
-- ---------------------------------------------------------------------------
create or replace view public.v_receivable_invoices
with (security_invoker = true)
as
select
    si.org_id,
    si.id,
    si.invoice_number,
    si.invoice_date,
    si.due_date,
    si.customer_id,
    coalesce(c.name, si.customer_name) as customer_name,
    c.mobile,
    c.city,
    si.total_amount,
    si.received_amount,
    si.outstanding_amount,
    greatest(0, current_date - coalesce(si.due_date, si.invoice_date)) as days_overdue,
    case
        when coalesce(si.due_date, si.invoice_date) >= current_date then 'current'
        when current_date - coalesce(si.due_date, si.invoice_date) <= 30 then '1-30'
        when current_date - coalesce(si.due_date, si.invoice_date) <= 60 then '31-60'
        when current_date - coalesce(si.due_date, si.invoice_date) <= 90 then '61-90'
        else '90+'
    end as ageing_bucket
from public.sales_invoices si
left join public.customers c on c.id = si.customer_id
where si.outstanding_amount > 0
  and not si.is_cancelled;

create or replace view public.v_receivables_ageing
with (security_invoker = true)
as
select
    org_id,
    ageing_bucket,
    count(*) as invoice_count,
    coalesce(sum(outstanding_amount), 0) as amount
from public.v_receivable_invoices
group by org_id, ageing_bucket;

-- ---------------------------------------------------------------------------
-- Product performance
-- ---------------------------------------------------------------------------
create or replace view public.v_product_sales
with (security_invoker = true)
as
select
    sii.org_id,
    sii.product_id,
    coalesce(p.name, sii.name) as product_name,
    coalesce(p.sku, sii.sku) as sku,
    p.category,
    coalesce(sum(sii.quantity), 0) as quantity_sold,
    coalesce(sum(sii.total_amount), 0) as revenue,
    count(distinct sii.invoice_id) as invoice_count
from public.sales_invoice_items sii
left join public.products p on p.id = sii.product_id
group by sii.org_id, sii.product_id, coalesce(p.name, sii.name), coalesce(p.sku, sii.sku), p.category;

-- ---------------------------------------------------------------------------
-- Customer ledger (opening, invoices, payments, returns) + running balance
-- ---------------------------------------------------------------------------
create or replace view public.v_customer_ledger
with (security_invoker = true)
as
with entries as (
    select
        c.org_id,
        c.id as customer_id,
        coalesce(o.books_from, current_date) as entry_date,
        'opening'::text as entry_type,
        'Opening balance'::text as description,
        null::text as reference,
        c.opening_balance as debit,
        0::numeric as credit,
        null::uuid as invoice_id,
        null::uuid as payment_id,
        0 as sort_key
    from public.customers c
    join public.organizations o on o.id = c.org_id
    where c.opening_balance <> 0

    union all

    select
        si.org_id,
        si.customer_id,
        si.invoice_date,
        'invoice',
        'Invoice ' || si.invoice_number,
        si.invoice_number,
        si.total_amount,
        0,
        si.id,
        null,
        1
    from public.sales_invoices si
    where si.customer_id is not null and not si.is_cancelled

    union all

    select
        cp.org_id,
        cp.customer_id,
        cp.payment_date,
        'payment',
        'Payment' || case when cp.invoice_number is not null then ' for ' || cp.invoice_number else '' end,
        cp.reference,
        0,
        cp.amount,
        cp.invoice_id,
        cp.id,
        2
    from public.customer_payments cp
    where cp.customer_id is not null
)
select
    org_id,
    customer_id,
    entry_date,
    entry_type,
    description,
    reference,
    debit,
    credit,
    sum(debit - credit) over (
        partition by org_id, customer_id
        order by entry_date, sort_key, description
        rows between unbounded preceding and current row
    ) as balance,
    invoice_id,
    payment_id
from entries;

-- ---------------------------------------------------------------------------
-- Supplier ledger
-- ---------------------------------------------------------------------------
create or replace view public.v_supplier_ledger
with (security_invoker = true)
as
with entries as (
    select
        s.org_id,
        s.id as supplier_id,
        coalesce(o.books_from, current_date) as entry_date,
        'opening'::text as entry_type,
        'Opening balance'::text as description,
        null::text as reference,
        0::numeric as debit,
        s.opening_balance as credit,
        null::uuid as purchase_invoice_id,
        null::uuid as payment_id,
        0 as sort_key
    from public.suppliers s
    join public.organizations o on o.id = s.org_id
    where s.opening_balance <> 0

    union all

    select
        pi.org_id,
        pi.supplier_id,
        pi.purchase_date,
        'purchase',
        'Purchase ' || pi.purchase_number,
        pi.purchase_number,
        0,
        pi.total_amount,
        pi.id,
        null,
        1
    from public.purchase_invoices pi
    where pi.supplier_id is not null and not pi.is_cancelled

    union all

    select
        sp.org_id,
        sp.supplier_id,
        sp.payment_date,
        'payment',
        'Payment',
        sp.reference,
        sp.amount,
        0,
        sp.invoice_id,
        sp.id,
        2
    from public.supplier_payments sp
    where sp.supplier_id is not null
)
select
    org_id,
    supplier_id,
    entry_date,
    entry_type,
    description,
    reference,
    debit,
    credit,
    sum(credit - debit) over (
        partition by org_id, supplier_id
        order by entry_date, sort_key, description
        rows between unbounded preceding and current row
    ) as balance,
    purchase_invoice_id,
    payment_id
from entries;

-- ---------------------------------------------------------------------------
-- Dispatch pipeline counters
-- ---------------------------------------------------------------------------
create or replace view public.v_dispatch_summary
with (security_invoker = true)
as
select
    d.org_id,
    count(*) as total,
    count(*) filter (where d.packing_status = 'not_packed') as not_packed,
    count(*) filter (where d.packing_status = 'packed') as packed,
    count(*) filter (where d.dispatch_status in ('ready', 'dispatched')) as awaiting_delivery,
    count(*) filter (where d.dispatch_status = 'in_transit') as in_transit,
    count(*) filter (where d.dispatch_status = 'delivered') as delivered,
    count(*) filter (where d.dispatch_status in ('failed', 'returned')) as failed
from public.dispatches d
group by d.org_id;

grant select on public.users to authenticated;
grant select on public.v_dashboard_kpis to authenticated;
grant select on public.v_monthly_sales to authenticated;
grant select on public.v_customer_sales to authenticated;
grant select on public.v_receivable_invoices to authenticated;
grant select on public.v_receivables_ageing to authenticated;
grant select on public.v_product_sales to authenticated;
grant select on public.v_customer_ledger to authenticated;
grant select on public.v_supplier_ledger to authenticated;
grant select on public.v_dispatch_summary to authenticated;
