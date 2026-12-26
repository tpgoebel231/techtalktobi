create table if not exists tad_versions (
  id text primary key,
  label text not null,
  software_build text not null,
  sort_order integer not null,
  active boolean not null default true
);

insert into tad_versions (id, label, software_build, sort_order, active)
values ('tad-14.3.13', 'TAD 14.3.13', '2026.45.100', 1, true)
on conflict (id) do nothing;

create table if not exists tad_votes (
  id text primary key,
  device_id text not null,
  version_id text not null references tad_versions (id),
  country text not null,
  region text not null,
  road text not null,
  unsupervised text not null,
  ratings jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (device_id, version_id)
);

create index if not exists tad_votes_version_idx on tad_votes (version_id);
create index if not exists tad_votes_filter_idx on tad_votes (version_id, country, region, road);
create index if not exists tad_votes_updated_idx on tad_votes (updated_at desc);
