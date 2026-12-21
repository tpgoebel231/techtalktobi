create table if not exists doodle_polls (
  id text primary key,
  title text not null,
  host_timezone text not null,
  slot_minutes integer not null,
  options jsonb not null,
  admin_token_hash text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

create table if not exists doodle_votes (
  poll_id text not null references doodle_polls (id) on delete cascade,
  id text not null,
  name text not null,
  votes jsonb not null,
  edit_token_hash text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (poll_id, id)
);

create index if not exists doodle_votes_poll_id_idx on doodle_votes (poll_id);
