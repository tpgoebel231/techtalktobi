alter table tad_comment_reports add column if not exists ip_hash text;

create index if not exists tad_comment_reports_ip_idx on tad_comment_reports (comment_id, ip_hash);
