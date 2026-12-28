-- Remove demo and test votes only. Real votes stay.
delete from tad_votes
where device_id in ('demo-1', 'demo-2', 'demo-3')
   or device_id like 'demo-%'
   or device_id like 'test-%';
