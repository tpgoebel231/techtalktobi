-- Remove the second end-to-end test vote only. Demo votes and every other device stay.
delete from tad_votes where device_id = 'test-stefan-e2e-0002';
