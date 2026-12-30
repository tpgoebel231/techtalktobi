create table if not exists tad_comment_translations (
  vote_id text not null,
  criterion_id text not null,
  src_lang text not null,
  de text not null,
  en text not null,
  source_hash text not null,
  primary key (vote_id, criterion_id)
);
