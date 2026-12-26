drop index if exists tad_comment_reports_ip_idx;

alter table tad_comment_reports drop column if exists ip_hash;
