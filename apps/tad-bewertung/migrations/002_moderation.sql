alter table tad_versions add column if not exists label_de text;
alter table tad_versions add column if not exists label_ch text;

update tad_versions
set label_de = coalesce(label_de, label),
    label_ch = coalesce(label_ch, label)
where label_de is null or label_ch is null;

create table if not exists tad_comment_state (
  comment_id text primary key,
  hidden boolean not null default false,
  deleted boolean not null default false,
  report_count integer not null default 0,
  updated_at timestamptz not null
);

create table if not exists tad_comment_reports (
  comment_id text not null,
  device_id text not null,
  created_at timestamptz not null,
  primary key (comment_id, device_id)
);

create index if not exists tad_comment_reports_comment_idx on tad_comment_reports (comment_id);
