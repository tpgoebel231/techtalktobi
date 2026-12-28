alter table tad_votes add column if not exists recovery_hash text;

create unique index if not exists tad_votes_recovery_hash_idx
  on tad_votes (recovery_hash)
  where recovery_hash is not null;
