-- Wholesale CRM - initial schema
-- Imported Innoventry records are keyed by (org_id, source_system, source_id).
-- CRM-owned columns are never included in the sync payloads, so an upsert can
-- update source data without overwriting dispatch, notes or follow-ups.

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Organisation and users
-- ---------------------------------------------------------------------------
create table if not exists public.organizations (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    slug text not null unique,
    innoventry_company text,
    innoventry_guid text,
    gstin text,
    address text,
    city text,
    state text,
    pincode text,
    phone text,
    email text,
    books_from date,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.roles (
    key text primary key,
    name text not null,
    description text
);

insert into public.roles (key, name, description) values
    ('owner', 'Owner', 'Full access, including billing and organisation settings'),
    ('admin', 'Administrator', 'Full operational access'),
    ('manager', 'Manager', 'Manage sales, customers, dispatch and reports'),
    ('accountant', 'Accountant', 'Payments, expenses and financial reports'),
    ('sales', 'Sales', 'Customers, follow-ups and reminders'),
    ('dispatch', 'Dispatch', 'Packing, parcels and courier tracking'),
    ('viewer', 'Viewer', 'Read-only access')
on conflict (key) do nothing;

create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    org_id uuid not null references public.organizations(id) on delete cascade,
    email text,
    full_name text,
    role text not null default 'viewer' references public.roles(key),
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index if not exists profiles_org_idx on public.profiles(org_id);

-- ---------------------------------------------------------------------------
-- Customers and suppliers
-- ---------------------------------------------------------------------------
create table if not exists public.customers (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'innoventry',
    source_id text,
    source_hash text,
    source_created_at timestamp,
    source_modified_at timestamp,
    source_deleted_at timestamptz,
    name text not null,
    print_name text,
    contact_person text,
    mobile text,
    whatsapp text,
    alternate_mobile text,
    email text,
    gstin text,
    pan text,
    customer_type text not null default 'wholesale',
    category text,
    billing_address text,
    city text,
    state text,
    pincode text,
    credit_limit numeric(14,2) not null default 0,
    payment_terms_days integer not null default 0,
    opening_balance numeric(14,2) not null default 0,
    source_notes text,
    notes text,
    tags text[] not null default '{}',
    assigned_to uuid references public.profiles(id) on delete set null,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint customers_source_unique unique (org_id, source_system, source_id)
);
create index if not exists customers_org_name_idx on public.customers(org_id, name);
create index if not exists customers_mobile_idx on public.customers(org_id, mobile);
create index if not exists customers_gstin_idx on public.customers(org_id, gstin);
create index if not exists customers_name_trgm_idx on public.customers using gin (name gin_trgm_ops);

create table if not exists public.customer_addresses (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    customer_id uuid not null references public.customers(id) on delete cascade,
    label text not null default 'Shipping',
    contact_person text,
    mobile text,
    line1 text,
    line2 text,
    city text,
    state text,
    pincode text,
    is_default boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index if not exists customer_addresses_customer_idx on public.customer_addresses(customer_id);

create table if not exists public.suppliers (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'innoventry',
    source_id text,
    source_hash text,
    source_created_at timestamp,
    source_modified_at timestamp,
    source_deleted_at timestamptz,
    name text not null,
    print_name text,
    contact_person text,
    mobile text,
    whatsapp text,
    alternate_mobile text,
    email text,
    gstin text,
    pan text,
    billing_address text,
    city text,
    state text,
    pincode text,
    credit_limit numeric(14,2) not null default 0,
    payment_terms text,
    opening_balance numeric(14,2) not null default 0,
    bank_name text,
    bank_account text,
    bank_ifsc text,
    source_notes text,
    notes text,
    tags text[] not null default '{}',
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint suppliers_source_unique unique (org_id, source_system, source_id)
);
create index if not exists suppliers_org_name_idx on public.suppliers(org_id, name);

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------
create table if not exists public.products (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'innoventry',
    source_id text,
    source_hash text,
    source_created_at timestamp,
    source_modified_at timestamp,
    source_deleted_at timestamptz,
    sku text,
    name text not null,
    description text,
    category text,
    brand text,
    unit text,
    hsn_code text,
    purchase_rate numeric(14,2) not null default 0,
    sales_rate numeric(14,2) not null default 0,
    wholesale_rate numeric(14,2) not null default 0,
    mrp numeric(14,2) not null default 0,
    stock_snapshot numeric(14,3) not null default 0,
    reorder_level numeric(14,3) not null default 0,
    is_active boolean not null default true,
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint products_source_unique unique (org_id, source_system, source_id)
);
create index if not exists products_org_name_idx on public.products(org_id, name);
create index if not exists products_sku_idx on public.products(org_id, sku);
create index if not exists products_name_trgm_idx on public.products using gin (name gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Sales
-- ---------------------------------------------------------------------------
create table if not exists public.sales_invoices (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'innoventry',
    source_id text,
    source_hash text,
    source_created_at timestamp,
    source_modified_at timestamp,
    source_deleted_at timestamptz,
    invoice_number text not null,
    invoice_date date not null,
    due_date date,
    customer_id uuid references public.customers(id) on delete set null,
    customer_source_id text,
    customer_name text,
    billing_address text,
    shipping_address text,
    taxable_amount numeric(14,2) not null default 0,
    tax_amount numeric(14,2) not null default 0,
    freight_amount numeric(14,2) not null default 0,
    round_off numeric(14,2) not null default 0,
    total_amount numeric(14,2) not null default 0,
    received_amount numeric(14,2) not null default 0,
    return_amount numeric(14,2) not null default 0,
    outstanding_amount numeric(14,2) not null default 0,
    payment_status text not null default 'unpaid'
        check (payment_status in ('unpaid','partial','paid','overpaid')),
    source_status text,
    source_reference text,
    source_notes text,
    internal_notes text,
    is_cancelled boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint sales_invoices_source_unique unique (org_id, source_system, source_id)
);
create index if not exists sales_invoices_customer_idx on public.sales_invoices(org_id, customer_id, invoice_date desc);
create index if not exists sales_invoices_date_idx on public.sales_invoices(org_id, invoice_date desc);
create index if not exists sales_invoices_number_idx on public.sales_invoices(org_id, invoice_number);
create index if not exists sales_invoices_due_idx on public.sales_invoices(org_id, due_date) where payment_status <> 'paid' and not is_cancelled;

create table if not exists public.sales_invoice_items (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'innoventry',
    source_id text,
    invoice_id uuid not null references public.sales_invoices(id) on delete cascade,
    product_id uuid references public.products(id) on delete set null,
    product_source_id text,
    sku text,
    name text not null,
    description text,
    quantity numeric(14,3) not null default 0,
    free_quantity numeric(14,3) not null default 0,
    unit text,
    rate numeric(14,2) not null default 0,
    discount_amount numeric(14,2) not null default 0,
    discount_percent numeric(8,3) not null default 0,
    taxable_amount numeric(14,2) not null default 0,
    tax_rate numeric(8,3) not null default 0,
    tax_amount numeric(14,2) not null default 0,
    total_amount numeric(14,2) not null default 0,
    position integer not null default 0,
    created_at timestamptz not null default now(),
    constraint sales_invoice_items_source_unique unique (org_id, source_system, source_id)
);
create index if not exists sales_invoice_items_invoice_idx on public.sales_invoice_items(invoice_id);
create index if not exists sales_invoice_items_product_idx on public.sales_invoice_items(org_id, product_id);

create table if not exists public.customer_payments (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'innoventry',
    source_id text,
    source_hash text,
    source_created_at timestamp,
    source_modified_at timestamp,
    customer_id uuid references public.customers(id) on delete set null,
    invoice_id uuid references public.sales_invoices(id) on delete set null,
    invoice_source_id text,
    invoice_number text,
    amount numeric(14,2) not null,
    payment_date date not null,
    payment_mode text,
    ledger_name text,
    reference text,
    source_notes text,
    notes text,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint customer_payments_source_unique unique (org_id, source_system, source_id)
);
create index if not exists customer_payments_customer_idx on public.customer_payments(org_id, customer_id, payment_date desc);
create index if not exists customer_payments_invoice_idx on public.customer_payments(invoice_id);

create table if not exists public.payment_allocations (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    customer_payment_id uuid references public.customer_payments(id) on delete cascade,
    supplier_payment_id uuid,
    invoice_id uuid references public.sales_invoices(id) on delete cascade,
    purchase_invoice_id uuid,
    amount numeric(14,2) not null,
    created_at timestamptz not null default now()
);
create index if not exists payment_allocations_payment_idx on public.payment_allocations(customer_payment_id);
create index if not exists payment_allocations_invoice_idx on public.payment_allocations(invoice_id);

-- ---------------------------------------------------------------------------
-- Purchases
-- ---------------------------------------------------------------------------
create table if not exists public.purchase_invoices (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'innoventry',
    source_id text,
    source_hash text,
    source_created_at timestamp,
    source_modified_at timestamp,
    source_deleted_at timestamptz,
    purchase_number text not null,
    purchase_date date not null,
    due_date date,
    supplier_id uuid references public.suppliers(id) on delete set null,
    supplier_source_id text,
    supplier_name text,
    order_reference text,
    taxable_amount numeric(14,2) not null default 0,
    tax_amount numeric(14,2) not null default 0,
    freight_amount numeric(14,2) not null default 0,
    round_off numeric(14,2) not null default 0,
    total_amount numeric(14,2) not null default 0,
    paid_amount numeric(14,2) not null default 0,
    outstanding_amount numeric(14,2) not null default 0,
    payment_status text not null default 'unpaid'
        check (payment_status in ('unpaid','partial','paid','overpaid')),
    source_status text,
    source_notes text,
    internal_notes text,
    is_cancelled boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint purchase_invoices_source_unique unique (org_id, source_system, source_id)
);
create index if not exists purchase_invoices_supplier_idx on public.purchase_invoices(org_id, supplier_id, purchase_date desc);

create table if not exists public.purchase_invoice_items (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'innoventry',
    source_id text,
    invoice_id uuid not null references public.purchase_invoices(id) on delete cascade,
    product_id uuid references public.products(id) on delete set null,
    product_source_id text,
    sku text,
    name text not null,
    quantity numeric(14,3) not null default 0,
    unit text,
    rate numeric(14,2) not null default 0,
    discount_amount numeric(14,2) not null default 0,
    taxable_amount numeric(14,2) not null default 0,
    tax_rate numeric(8,3) not null default 0,
    tax_amount numeric(14,2) not null default 0,
    total_amount numeric(14,2) not null default 0,
    position integer not null default 0,
    created_at timestamptz not null default now(),
    constraint purchase_invoice_items_source_unique unique (org_id, source_system, source_id)
);
create index if not exists purchase_invoice_items_invoice_idx on public.purchase_invoice_items(invoice_id);

create table if not exists public.supplier_payments (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'innoventry',
    source_id text,
    source_hash text,
    supplier_id uuid references public.suppliers(id) on delete set null,
    invoice_id uuid references public.purchase_invoices(id) on delete set null,
    amount numeric(14,2) not null,
    payment_date date not null,
    payment_mode text,
    reference text,
    notes text,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint supplier_payments_source_unique unique (org_id, source_system, source_id)
);

-- ---------------------------------------------------------------------------
-- Returns
-- ---------------------------------------------------------------------------
create table if not exists public.sales_returns (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'crm',
    source_id text,
    return_number text,
    return_date date not null default current_date,
    invoice_id uuid references public.sales_invoices(id) on delete set null,
    customer_id uuid references public.customers(id) on delete set null,
    reason text,
    total_amount numeric(14,2) not null default 0,
    refund_amount numeric(14,2) not null default 0,
    status text not null default 'open' check (status in ('open','approved','refunded','rejected')),
    notes text,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint sales_returns_source_unique unique (org_id, source_system, source_id)
);

create table if not exists public.sales_return_items (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    return_id uuid not null references public.sales_returns(id) on delete cascade,
    product_id uuid references public.products(id) on delete set null,
    quantity numeric(14,3) not null default 0,
    rate numeric(14,2) not null default 0,
    total_amount numeric(14,2) not null default 0,
    reason text,
    created_at timestamptz not null default now()
);

create table if not exists public.purchase_returns (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    source_system text not null default 'crm',
    source_id text,
    return_number text,
    return_date date not null default current_date,
    purchase_invoice_id uuid references public.purchase_invoices(id) on delete set null,
    supplier_id uuid references public.suppliers(id) on delete set null,
    reason text,
    total_amount numeric(14,2) not null default 0,
    refund_amount numeric(14,2) not null default 0,
    status text not null default 'open' check (status in ('open','approved','refunded','rejected')),
    notes text,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint purchase_returns_source_unique unique (org_id, source_system, source_id)
);

create table if not exists public.purchase_return_items (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    return_id uuid not null references public.purchase_returns(id) on delete cascade,
    product_id uuid references public.products(id) on delete set null,
    quantity numeric(14,3) not null default 0,
    rate numeric(14,2) not null default 0,
    total_amount numeric(14,2) not null default 0,
    reason text,
    created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Dispatch and parcels
-- ---------------------------------------------------------------------------
create table if not exists public.dispatches (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    invoice_id uuid not null references public.sales_invoices(id) on delete cascade,
    customer_id uuid references public.customers(id) on delete set null,
    delivery_address text,
    packing_status text not null default 'not_packed'
        check (packing_status in ('not_packed','packed','ready')),
    dispatch_status text not null default 'not_dispatched'
        check (dispatch_status in ('not_dispatched','ready','dispatched','in_transit','delivered','failed','returned')),
    courier_company text,
    tracking_number text,
    parcels_count integer not null default 1,
    weight_kg numeric(10,3),
    freight_cost numeric(14,2) not null default 0,
    dispatch_date date,
    expected_delivery_date date,
    actual_delivery_date date,
    delivery_status text,
    proof_url text,
    remarks text,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint dispatches_invoice_unique unique (invoice_id)
);
create index if not exists dispatches_org_status_idx on public.dispatches(org_id, dispatch_status);
create index if not exists dispatches_tracking_idx on public.dispatches(org_id, tracking_number);

create table if not exists public.parcels (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    dispatch_id uuid not null references public.dispatches(id) on delete cascade,
    invoice_id uuid references public.sales_invoices(id) on delete set null,
    parcel_number text,
    tracking_number text,
    courier_company text,
    weight_kg numeric(10,3),
    freight_cost numeric(14,2) not null default 0,
    status text not null default 'not_packed'
        check (status in ('not_packed','packed','ready','dispatched','in_transit','delivered','failed','returned')),
    dispatched_at date,
    delivered_at date,
    proof_url text,
    remarks text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index if not exists parcels_dispatch_idx on public.parcels(dispatch_id);
create index if not exists parcels_tracking_idx on public.parcels(org_id, tracking_number);

create table if not exists public.courier_events (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    parcel_id uuid not null references public.parcels(id) on delete cascade,
    event_time timestamptz not null default now(),
    status text,
    location text,
    description text,
    source text not null default 'manual',
    created_at timestamptz not null default now()
);
create index if not exists courier_events_parcel_idx on public.courier_events(parcel_id, event_time desc);

-- ---------------------------------------------------------------------------
-- Reminders, follow-ups, expenses, communication
-- ---------------------------------------------------------------------------
create table if not exists public.reminders (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    type text not null,
    entity_type text,
    entity_id uuid,
    title text not null,
    message text,
    due_at timestamptz,
    status text not null default 'pending' check (status in ('pending','done','dismissed','snoozed')),
    priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
    assigned_to uuid references public.profiles(id) on delete set null,
    auto_rule text,
    dedupe_key text,
    completed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create unique index if not exists reminders_dedupe_idx on public.reminders(org_id, dedupe_key) where dedupe_key is not null;
create index if not exists reminders_due_idx on public.reminders(org_id, status, due_at);

create table if not exists public.follow_up_tasks (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    type text not null default 'follow_up',
    entity_type text,
    entity_id uuid,
    title text not null,
    notes text,
    due_date date,
    status text not null default 'open' check (status in ('open','in_progress','done','cancelled')),
    priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
    assigned_to uuid references public.profiles(id) on delete set null,
    outcome text,
    completed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index if not exists follow_up_tasks_due_idx on public.follow_up_tasks(org_id, status, due_date);

create table if not exists public.expenses (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    category text not null check (category in ('courier','transport','packaging','loading','staff','rent','utilities','other')),
    expense_date date not null default current_date,
    amount numeric(14,2) not null,
    payment_method text,
    vendor text,
    reference text,
    notes text,
    receipt_url text,
    source_system text not null default 'crm',
    source_id text,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint expenses_source_unique unique (org_id, source_system, source_id)
);
create index if not exists expenses_date_idx on public.expenses(org_id, expense_date desc);

create table if not exists public.attachments (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    entity_type text not null,
    entity_id uuid not null,
    file_name text not null,
    storage_path text not null,
    mime_type text,
    size_bytes bigint,
    uploaded_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now()
);
create index if not exists attachments_entity_idx on public.attachments(org_id, entity_type, entity_id);

create table if not exists public.notification_logs (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    reminder_id uuid references public.reminders(id) on delete set null,
    channel text not null,
    recipient text,
    subject text,
    body text,
    status text not null default 'queued',
    sent_at timestamptz,
    error text,
    created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Ledgers (stored for fast reporting and offline reconciliation)
-- ---------------------------------------------------------------------------
create table if not exists public.customer_ledgers (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    customer_id uuid not null references public.customers(id) on delete cascade,
    entry_date date not null,
    entry_type text not null check (entry_type in ('opening','invoice','payment','return','adjustment','refund')),
    reference text,
    description text,
    invoice_id uuid references public.sales_invoices(id) on delete set null,
    payment_id uuid references public.customer_payments(id) on delete set null,
    debit numeric(14,2) not null default 0,
    credit numeric(14,2) not null default 0,
    balance numeric(14,2) not null default 0,
    source_system text not null default 'crm',
    source_id text,
    created_at timestamptz not null default now()
);
create index if not exists customer_ledgers_customer_idx on public.customer_ledgers(org_id, customer_id, entry_date);

create table if not exists public.supplier_ledgers (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    supplier_id uuid not null references public.suppliers(id) on delete cascade,
    entry_date date not null,
    entry_type text not null check (entry_type in ('opening','purchase','payment','return','adjustment','refund')),
    reference text,
    description text,
    purchase_invoice_id uuid references public.purchase_invoices(id) on delete set null,
    payment_id uuid references public.supplier_payments(id) on delete set null,
    debit numeric(14,2) not null default 0,
    credit numeric(14,2) not null default 0,
    balance numeric(14,2) not null default 0,
    source_system text not null default 'crm',
    source_id text,
    created_at timestamptz not null default now()
);
create index if not exists supplier_ledgers_supplier_idx on public.supplier_ledgers(org_id, supplier_id, entry_date);

-- ---------------------------------------------------------------------------
-- Sync, audit and settings
-- ---------------------------------------------------------------------------
create table if not exists public.sync_history (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    snapshot_id text,
    company text,
    folder text,
    archive_sha256 text,
    dump_sha256 text,
    status text not null,
    counts jsonb not null default '{}'::jsonb,
    error text,
    agent_version text,
    started_at timestamptz,
    finished_at timestamptz,
    created_at timestamptz not null default now()
);
create index if not exists sync_history_org_idx on public.sync_history(org_id, created_at desc);

create table if not exists public.source_snapshots (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organizations(id) on delete cascade,
    snapshot_key text not null,
    company text,
    folder text,
    archive_sha256 text not null,
    dump_sha256 text,
    source_path text,
    mirrored_path text,
    counts jsonb not null default '{}'::jsonb,
    warnings jsonb not null default '[]'::jsonb,
    processed_at timestamptz,
    created_at timestamptz not null default now(),
    constraint source_snapshots_key_unique unique (org_id, snapshot_key),
    constraint source_snapshots_checksum_unique unique (org_id, archive_sha256)
);

create table if not exists public.audit_logs (
    id bigserial primary key,
    org_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid references public.profiles(id) on delete set null,
    table_name text not null,
    record_id text,
    action text not null,
    old_data jsonb,
    new_data jsonb,
    ip inet,
    created_at timestamptz not null default now()
);
create index if not exists audit_logs_org_idx on public.audit_logs(org_id, created_at desc);

create table if not exists public.app_settings (
    org_id uuid not null references public.organizations(id) on delete cascade,
    key text not null,
    value jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now(),
    primary key (org_id, key)
);

-- ---------------------------------------------------------------------------
-- Updated-at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

do $$
declare
    t text;
begin
    foreach t in array array[
        'organizations','profiles','customers','customer_addresses','suppliers','products',
        'sales_invoices','customer_payments','purchase_invoices','supplier_payments',
        'sales_returns','purchase_returns','dispatches','parcels','reminders',
        'follow_up_tasks','expenses'
    ]
    loop
        execute format('drop trigger if exists set_updated_at on public.%I', t);
        execute format(
            'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
            t
        );
    end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Protect imported invoice fields from browser edits.
-- The sync agent uses the service role, so it can still update source values.
-- ---------------------------------------------------------------------------
create or replace function public.guard_imported_invoice()
returns trigger
language plpgsql
as $$
declare
    jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
    if jwt_role = 'service_role'
       or current_user in ('postgres', 'service_role', 'supabase_admin') then
        return new;
    end if;
    if old.source_system = 'innoventry' then
        if new.invoice_number is distinct from old.invoice_number
           or new.invoice_date is distinct from old.invoice_date
           or new.due_date is distinct from old.due_date
           or new.customer_id is distinct from old.customer_id
           or new.taxable_amount is distinct from old.taxable_amount
           or new.tax_amount is distinct from old.tax_amount
           or new.total_amount is distinct from old.total_amount
           or new.received_amount is distinct from old.received_amount
           or new.return_amount is distinct from old.return_amount
           or new.outstanding_amount is distinct from old.outstanding_amount
           or new.payment_status is distinct from old.payment_status
           or new.is_cancelled is distinct from old.is_cancelled then
            raise exception 'Imported Innoventry invoice fields are read-only'
                using errcode = '42501';
        end if;
    end if;
    return new;
end;
$$;

drop trigger if exists guard_imported_invoice on public.sales_invoices;
create trigger guard_imported_invoice
before update on public.sales_invoices
for each row execute function public.guard_imported_invoice();
