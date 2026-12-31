create table if not exists tad_adminvote_nonces (
  nonce_hash text primary key,
  expires_at timestamptz not null
);

create index if not exists tad_adminvote_nonces_expires_idx
  on tad_adminvote_nonces (expires_at);
