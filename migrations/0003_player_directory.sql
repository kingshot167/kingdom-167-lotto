CREATE TABLE IF NOT EXISTS kingdom_players (
  governor_id TEXT PRIMARY KEY,
  kingdom_id INTEGER NOT NULL DEFAULT 167,
  nick_name TEXT NOT NULL,
  avatar_url TEXT,
  alliance_abbr TEXT NOT NULL DEFAULT '',
  alliance_name TEXT NOT NULL DEFAULT '',
  last_seen_at TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS kingdom_players_name_idx ON kingdom_players(kingdom_id, nick_name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS kingdom_players_alliance_idx ON kingdom_players(kingdom_id, alliance_abbr);

CREATE TABLE IF NOT EXISTS kingdom_directory_state (
  kingdom_id INTEGER PRIMARY KEY,
  alliance_tags TEXT,
  alliance_count INTEGER NOT NULL DEFAULT 0,
  cursor INTEGER NOT NULL DEFAULT 0,
  complete INTEGER NOT NULL DEFAULT 0,
  sync_started_at TEXT,
  last_complete_at TEXT,
  lock_until INTEGER NOT NULL DEFAULT 0,
  refresh_after INTEGER NOT NULL DEFAULT 0,
  sync_error TEXT,
  legacy_migrated INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO kingdom_directory_state (kingdom_id) VALUES (167);

CREATE TABLE IF NOT EXISTS player_cycle_signups (
  cycle_index INTEGER NOT NULL,
  governor_id TEXT NOT NULL,
  nick_name_snapshot TEXT NOT NULL,
  avatar_url_snapshot TEXT,
  alliance_snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (cycle_index, governor_id)
);
CREATE INDEX IF NOT EXISTS player_cycle_signups_cycle_idx ON player_cycle_signups(cycle_index, created_at);

CREATE TABLE IF NOT EXISTS player_lotto_picks (
  id TEXT PRIMARY KEY,
  cycle_index INTEGER NOT NULL,
  event_id TEXT NOT NULL,
  event_label TEXT NOT NULL,
  seq INTEGER NOT NULL,
  governor_id TEXT NOT NULL,
  nick_name_snapshot TEXT NOT NULL,
  avatar_url_snapshot TEXT,
  alliance_snapshot TEXT NOT NULL,
  failsafe INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (cycle_index, seq, governor_id)
);
CREATE INDEX IF NOT EXISTS player_lotto_picks_cycle_idx ON player_lotto_picks(cycle_index, seq);
CREATE INDEX IF NOT EXISTS player_lotto_picks_player_idx ON player_lotto_picks(governor_id, seq);


