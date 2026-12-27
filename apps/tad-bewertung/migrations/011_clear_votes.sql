-- Reset stored votes and per-comment state. Versions, schema, and criteria stay.
delete from tad_comment_state;
delete from tad_votes;
