create table if not exists tad_rate_limits (
  bucket_key text not null,
  window_start timestamptz not null,
  count integer not null,
  primary key (bucket_key, window_start)
);

create index if not exists tad_rate_limits_window_start_idx
  on tad_rate_limits (window_start);
