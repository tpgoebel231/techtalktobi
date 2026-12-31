create table if not exists tad_translation_nonces (
  signature_hash text primary key,
  expires_at timestamptz not null
);

create index if not exists tad_translation_nonces_expires_idx
  on tad_translation_nonces (expires_at);
