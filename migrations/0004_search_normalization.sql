ALTER TABLE kingdom_players ADD COLUMN search_name TEXT;
CREATE INDEX IF NOT EXISTS kingdom_players_search_name_idx ON kingdom_players(kingdom_id, search_name);
ALTER TABLE kingdom_directory_state ADD COLUMN normalize_lock_until INTEGER NOT NULL DEFAULT 0;
