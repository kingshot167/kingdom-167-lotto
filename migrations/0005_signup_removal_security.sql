ALTER TABLE player_cycle_signups ADD COLUMN removal_token_hash TEXT;

CREATE TABLE IF NOT EXISTS signup_admin_attempts (
  ip_hash TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
