create table if not exists tad_versions (
  id text primary key,
  label text not null,
  sort_order integer not null,
  active boolean not null default true
);

insert into tad_versions (id, label, sort_order, active)
values ('2026.45.100-fsd-14.3.13', '2026.45.100 (FSD 14.3.13)', 1, true)
on conflict (id) do nothing;

create table if not exists tad_votes (
  id text primary key,
  device_id text not null,
  version_id text not null references tad_versions (id),
  country text not null,
  region text not null,
  road_type text not null,
  unsupervised text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (device_id, version_id)
);

create table if not exists tad_ratings (
  vote_id text not null references tad_votes (id) on delete cascade,
  criterion_id text not null,
  score smallint,
  skipped boolean not null default false,
  comment text,
  primary key (vote_id, criterion_id)
);

create index if not exists tad_votes_version_idx on tad_votes (version_id);
create index if not exists tad_votes_filters_idx on tad_votes (version_id, country, region, road_type);
create index if not exists tad_ratings_criterion_idx on tad_ratings (criterion_id);
