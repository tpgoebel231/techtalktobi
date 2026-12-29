alter table tad_versions add column if not exists released_on date;
alter table tad_versions add column if not exists is_current boolean not null default false;

insert into tad_versions (id, label, software_build, sort_order, active, label_de, label_ch, released_on, is_current)
values
  ('tad-14.2.2.5', 'FSD (Supervised) 14.2.2.5', '2026.3.6', 1, true, 'FSD (Supervised) 14.2.2.5', 'FSD (Supervised) 14.2.2.5', '2026-04-01', false),
  ('tad-14.2.2.6', 'FSD (Supervised) 14.2.2.6', '', 2, true, 'FSD (Supervised) 14.2.2.6', 'FSD (Supervised) 14.2.2.6', '2026-06-01', false),
  ('tad-14.2.2.7', 'TAD 14.2.2.7', '2026.39.100', 3, true, 'TAD 14.2.2.7', 'TAD 14.2.2.7', '2026-11-10', false)
on conflict (id) do update set
  label = excluded.label,
  software_build = excluded.software_build,
  sort_order = excluded.sort_order,
  active = excluded.active,
  label_de = excluded.label_de,
  label_ch = excluded.label_ch,
  released_on = excluded.released_on,
  is_current = excluded.is_current;

update tad_versions
set sort_order = 4,
    released_on = '2026-12-04',
    is_current = true,
    label = 'TAD 14.3.13',
    label_de = 'TAD 14.3.13',
    label_ch = 'TAD 14.3.13'
where id = 'tad-14.3.13';
