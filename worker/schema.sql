-- One row per visitor per hackathon. The visitor is an HMAC of their IP address and a secret salt,
-- so a person can rate once (and change their rating) without the database ever holding an IP address.
CREATE TABLE IF NOT EXISTS ratings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hackathon_id TEXT NOT NULL,
  voter TEXT NOT NULL,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  learn INTEGER NOT NULL CHECK (learn BETWEEN 1 AND 5),
  verdict TEXT CHECK (verdict IN ('legit', 'suspicious')),
  took_part INTEGER NOT NULL DEFAULT 0,
  comment TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (hackathon_id, voter)
);
CREATE INDEX IF NOT EXISTS ratings_by_hackathon ON ratings (hackathon_id, hidden);
