create table if not exists tad_pending_codes (
  device_id text not null,
  version_id text not null references tad_versions (id),
  recovery_hash text not null,
  recovery_code_enc text not null,
  created_at timestamptz not null,
  primary key (device_id, version_id)
);

create unique index if not exists tad_pending_codes_recovery_hash_idx
  on tad_pending_codes (recovery_hash);

create index if not exists tad_pending_codes_created_at_idx
  on tad_pending_codes (created_at);
