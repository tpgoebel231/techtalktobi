create table if not exists review_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists review_batches (
  batch_id text primary key,
  generated_at timestamptz,
  uploaded_at timestamptz not null,
  payload jsonb not null
);

create table if not exists review_comments (
  batch_id text not null references review_batches (batch_id) on delete cascade,
  comment_id text not null,
  video_id text,
  payload jsonb not null,
  primary key (batch_id, comment_id)
);

create table if not exists review_decisions (
  batch_id text not null,
  comment_id text not null,
  payload jsonb not null,
  decided_at timestamptz not null,
  primary key (batch_id, comment_id)
);

create table if not exists review_submissions (
  id bigserial primary key,
  batch_id text not null,
  submitted_at timestamptz not null,
  comment_ids jsonb not null,
  count integer not null
);

create table if not exists review_login_failures (
  id bigserial primary key,
  ip_hash text not null,
  failed_at timestamptz not null default now()
);

create index if not exists review_login_failures_failed_at_idx
  on review_login_failures (failed_at);

create index if not exists review_login_failures_ip_hash_idx
  on review_login_failures (ip_hash, failed_at);

create table if not exists review_config_nonces (
  signature_hash text primary key,
  used_at timestamptz not null default now()
);
