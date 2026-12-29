create table if not exists tad_summaries (
  version_id text not null,
  lang text not null,
  section_id text not null,
  text text not null,
  comment_count integer not null,
  model text not null,
  input_hash text not null,
  generated_at timestamptz not null,
  primary key (version_id, lang, section_id)
);
