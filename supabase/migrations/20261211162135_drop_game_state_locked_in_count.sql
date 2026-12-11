-- Realtime fan-out fix, step 2 of 2 (contract).
-- The live lock-in count moved to round_progress in the previous migration,
-- and the deployed client no longer reads game_state.locked_in_count.
alter table public.game_state drop column locked_in_count;
