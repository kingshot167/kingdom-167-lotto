CREATE TABLE IF NOT EXISTS cycle_signups (
  cycle_index INTEGER NOT NULL,
  ign TEXT NOT NULL COLLATE NOCASE,
  alliance TEXT NOT NULL CHECK (alliance IN ('TNW', 'ONE', 'RYL', 'JUS', 'ITA')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (cycle_index, ign)
);

CREATE TABLE IF NOT EXISTS lotto_picks (
  id TEXT PRIMARY KEY,
  cycle_index INTEGER NOT NULL,
  event_id TEXT NOT NULL,
  event_label TEXT NOT NULL,
  seq INTEGER NOT NULL,
  ign TEXT NOT NULL COLLATE NOCASE,
  alliance TEXT NOT NULL,
  failsafe INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (cycle_index, seq, ign)
);
CREATE INDEX IF NOT EXISTS lotto_picks_cycle_idx ON lotto_picks(cycle_index, seq);
CREATE INDEX IF NOT EXISTS lotto_picks_ign_idx ON lotto_picks(ign, seq);

CREATE TABLE IF NOT EXISTS lotto_draw_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cycle_index INTEGER NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS lotto_draw_notes_cycle_idx ON lotto_draw_notes(cycle_index);
